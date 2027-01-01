use std::sync::Arc;

use async_trait::async_trait;
use injector_derive::ScopeInjectable;

use crate::ai_integration::services::picture_attacher::{PictureAttacher, PictureAttacherError};
use crate::ai_integration::utils::fit_picture::fit_picture;
use crate::assets::repositories::asset_repository::AssetRepository;
use crate::assets::services::asset_service::AssetService;
use crate::assets::utils::asset_src::decode_image_data_uri;
use crate::assets::value_objects::asset_id::{ASSET_SRC_PREFIX, AssetId};
use crate::database::transaction_manager::TransactionManager;

#[derive(ScopeInjectable)]
pub struct DefaultPictureAttacher {
    asset_repository: Arc<dyn AssetRepository>,
    asset_service: Arc<dyn AssetService>,
    transaction_manager: Arc<dyn TransactionManager>,
}

#[async_trait]
impl PictureAttacher for DefaultPictureAttacher {
    async fn attach(&self, src: &str) -> Result<AssetId, PictureAttacherError> {
        let data = match src.strip_prefix(ASSET_SRC_PREFIX) {
            Some(id) => {
                let id = AssetId::try_from(id.to_string())
                    .map_err(|_| PictureAttacherError::Unreadable)?;
                let asset = self.asset_repository.get(&id).await?;
                asset.ok_or(PictureAttacherError::Missing)?.data
            }
            None => {
                decode_image_data_uri(src)
                    .ok_or(PictureAttacherError::Unreadable)?
                    .1
            }
        };
        // Ends the read, as the write below would fail if anything else wrote meanwhile.
        self.transaction_manager.save_changes().await?;

        let picture = tokio::task::spawn_blocking(move || fit_picture(data))
            .await
            .ok()
            .flatten()
            .ok_or(PictureAttacherError::Unreadable)?;
        self.asset_service.store(&picture).await?;
        Ok(picture.id)
    }
}

#[cfg(test)]
mod tests {
    use injector::{injector::Injector, register_scope};

    use crate::assets::entities::asset::Asset;
    use crate::test_utils::create_test_injector;

    use super::*;

    async fn initialize_test_injector() -> Injector {
        let mut injector = create_test_injector().await;
        register_scope!(injector, dyn PictureAttacher, DefaultPictureAttacher);
        injector
    }

    #[tokio::test]
    async fn attach_large_stored_picture_stored_a_smaller_copy() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();
        let mut data = std::io::Cursor::new(Vec::new());
        image::RgbImage::new(3000, 10)
            .write_to(&mut data, image::ImageFormat::Png)
            .unwrap();
        let data = data.into_inner();
        let original = Asset {
            id: AssetId::from_bytes(&data),
            mime_type: "image/png".into(),
            data,
        };
        let assets = scope.resolve::<dyn AssetRepository>().await;
        assets.insert_if_missing(&original).await.unwrap();

        // Act

        let actual = scope
            .resolve::<dyn PictureAttacher>()
            .await
            .attach(&original.id.src())
            .await
            .unwrap();

        // Assert

        assert_ne!(original.id, actual);
        assert!(assets.get(&actual).await.unwrap().is_some());
    }

    #[tokio::test]
    async fn attach_svg_returned_unreadable_error() {
        // Arrange

        let injector = initialize_test_injector().await;
        let scope = injector.start_scope();

        // Act

        let actual = scope
            .resolve::<dyn PictureAttacher>()
            .await
            .attach("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")
            .await;

        // Assert

        assert!(matches!(actual, Err(PictureAttacherError::Unreadable)));
    }
}
