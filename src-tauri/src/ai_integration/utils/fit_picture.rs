use std::io::Cursor;

use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Rgba, RgbaImage, imageops};

use crate::ai_integration::utils::chat_pictures::MAX_SENT_PICTURES;
use crate::assets::entities::asset::Asset;
use crate::assets::value_objects::asset_id::AssetId;

/// The longest side sent, in pixels: providers shrink anything larger themselves, or refuse it.
const MAX_SIDE: u32 = 2000;

/// Small enough for all that are sent at once to fit in a request: Gemini takes up to 20 MB, and base64 adds a third.
const MAX_BYTES: usize = 13_000_000 / MAX_SENT_PICTURES;

const JPEG_QUALITY: u8 = 85;

/// The picture in `data` as a provider takes it, shrunk when it's too large, and without its metadata, which can
/// say where a photo was taken. `None` when it's in a format they don't take, or can't be read.
pub fn fit_picture(data: Vec<u8>) -> Option<Asset> {
    let reader = ImageReader::new(Cursor::new(&data))
        .with_guessed_format()
        .ok()?;
    let format = reader.format()?;
    let mut decoder = reader.into_decoder().ok()?;
    let (width, height) = decoder.dimensions();
    // Not every provider takes a GIF, and those that do read only its first frame, so it becomes a PNG.
    let is_taken = matches!(
        format,
        ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP
    );
    if is_taken
        && width.max(height) <= MAX_SIDE
        && data.len() <= MAX_BYTES
        && !has_metadata(&mut decoder)
        && !(format == ImageFormat::Png && may_have_png_metadata(&data))
    {
        drop(decoder);
        return Some(asset(data, format));
    }

    let orientation = decoder.orientation().ok()?;
    let mut picture = DynamicImage::from_decoder(decoder).ok()?;
    picture.apply_orientation(orientation);
    if width.max(height) > MAX_SIDE {
        picture = picture.resize(MAX_SIDE, MAX_SIDE, imageops::FilterType::Triangle);
    }

    // PNG keeps a screenshot's text sharp, but makes a photo too large.
    if format != ImageFormat::Jpeg {
        let mut png = Cursor::new(Vec::new());
        picture.write_to(&mut png, ImageFormat::Png).ok()?;
        if png.get_ref().len() <= MAX_BYTES {
            return Some(asset(png.into_inner(), ImageFormat::Png));
        }
    }
    let mut picture = on_white(&picture);
    loop {
        let mut jpeg = Vec::new();
        picture
            .write_with_encoder(JpegEncoder::new_with_quality(&mut jpeg, JPEG_QUALITY))
            .ok()?;
        if jpeg.len() <= MAX_BYTES {
            return Some(asset(jpeg, ImageFormat::Jpeg));
        }
        let (width, height) = (picture.width() * 3 / 4, picture.height() * 3 / 4);
        picture = picture.resize(width, height, imageops::FilterType::Triangle);
    }
}

/// Metadata that can't be read counts too.
fn has_metadata(decoder: &mut impl ImageDecoder) -> bool {
    !matches!(
        (
            decoder.exif_metadata(),
            decoder.xmp_metadata(),
            decoder.iptc_metadata()
        ),
        (Ok(None), Ok(None), Ok(None))
    )
}

/// Whether a PNG may have a text or EXIF chunk. `has_metadata` misses EXIF written as text, as ImageMagick does. The
/// names turning up in the pixels by chance only costs an encoding.
fn may_have_png_metadata(data: &[u8]) -> bool {
    data.windows(4)
        .any(|name| matches!(name, b"tEXt" | b"zTXt" | b"iTXt" | b"eXIf"))
}

/// JPEG has no transparency, which would turn black.
fn on_white(picture: &DynamicImage) -> DynamicImage {
    let mut canvas = RgbaImage::from_pixel(
        picture.width(),
        picture.height(),
        Rgba([255, 255, 255, 255]),
    );
    imageops::overlay(&mut canvas, &picture.to_rgba8(), 0, 0);
    DynamicImage::ImageRgba8(canvas).to_rgb8().into()
}

fn asset(data: Vec<u8>, format: ImageFormat) -> Asset {
    Asset {
        id: AssetId::from_bytes(&data),
        mime_type: format.to_mime_type().to_string(),
        data,
    }
}

#[cfg(test)]
mod tests {
    use image::ImageEncoder;

    use super::*;

    fn png(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = Cursor::new(Vec::new());
        RgbaImage::new(width, height)
            .write_to(&mut bytes, ImageFormat::Png)
            .unwrap();
        bytes.into_inner()
    }

    #[test]
    fn fit_picture_small_picture_kept_as_it_is() {
        // Arrange

        let data = png(40, 20);

        // Act

        let actual = fit_picture(data.clone()).unwrap();

        // Assert

        assert_eq!(data, actual.data);
        assert_eq!("image/png", actual.mime_type);
    }

    #[test]
    fn fit_picture_small_photo_with_metadata_turned_upright_without_it() {
        // Arrange

        // A TIFF header, then one entry: the orientation (0x0112), a quarter turn (6).
        let exif = b"II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0\0\0\0\0\0\0";
        let mut photo = Vec::new();
        let mut encoder = JpegEncoder::new(&mut photo);
        encoder.set_exif_metadata(exif.to_vec()).unwrap();
        image::RgbImage::new(40, 20)
            .write_with_encoder(encoder)
            .unwrap();

        // Act

        let actual = fit_picture(photo).unwrap();

        // Assert

        let mut decoder = ImageReader::with_format(Cursor::new(&actual.data), ImageFormat::Jpeg)
            .into_decoder()
            .unwrap();
        assert_eq!((20, 40), decoder.dimensions());
        assert!(!has_metadata(&mut decoder));
    }

    #[test]
    fn fit_picture_small_png_with_exif_as_text_kept_without_it() {
        // Arrange

        // After the signature and the header chunk. Readers skip a text chunk's wrong checksum.
        let text = b"Raw profile type exif\0GPS 52.1";
        let mut chunk = (text.len() as u32).to_be_bytes().to_vec();
        chunk.extend(b"tEXt");
        chunk.extend(text);
        chunk.extend([0; 4]);
        let mut data = png(40, 20);
        data.splice(33..33, chunk);

        // Act

        let actual = fit_picture(data).unwrap();

        // Assert

        assert_eq!("image/png", actual.mime_type);
        assert!(!may_have_png_metadata(&actual.data));
        let picture = image::load_from_memory(&actual.data).unwrap();
        assert_eq!((40, 20), (picture.width(), picture.height()));
    }

    #[test]
    fn fit_picture_too_wide_shrunk_keeping_its_proportions() {
        // Arrange

        let data = png(MAX_SIDE * 2, 1000);

        // Act

        let actual = fit_picture(data).unwrap();

        // Assert

        let shrunk = image::load_from_memory(&actual.data).unwrap();
        assert_eq!((MAX_SIDE, 500), (shrunk.width(), shrunk.height()));
        assert_eq!(AssetId::from_bytes(&actual.data), actual.id);
    }

    #[test]
    fn fit_picture_too_detailed_for_its_size_shrunk_until_it_fits() {
        // Arrange

        // Noise, which hardly compresses.
        const SIDE: u32 = 1300;
        let mut state = 1u32;
        let noise = image::RgbImage::from_fn(SIDE, SIDE, |_, _| {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let [_, red, green, blue] = state.to_le_bytes();
            image::Rgb([red, green, blue])
        });
        let mut data = Cursor::new(Vec::new());
        noise.write_to(&mut data, ImageFormat::Png).unwrap();

        // Act

        let actual = fit_picture(data.into_inner()).unwrap();

        // Assert

        assert!(actual.data.len() <= MAX_BYTES);
        let shrunk = image::load_from_memory(&actual.data).unwrap();
        assert!(shrunk.width() < SIDE);
    }

    #[test]
    fn fit_picture_gif_became_a_png() {
        // Arrange

        let mut gif = Cursor::new(Vec::new());
        RgbaImage::new(4, 4)
            .write_to(&mut gif, ImageFormat::Gif)
            .unwrap();

        // Act

        let actual = fit_picture(gif.into_inner()).unwrap();

        // Assert

        assert_eq!("image/png", actual.mime_type);
        assert_eq!(ImageFormat::Png, image::guess_format(&actual.data).unwrap());
    }

    #[test]
    fn fit_picture_not_a_readable_picture_returned_none() {
        // Arrange

        let files = [b"<svg></svg>".to_vec(), png(10, 10)[..20].to_vec()];

        // Act

        let actual = files.map(fit_picture);

        // Assert

        assert_eq!([None, None], actual);
    }

    #[test]
    fn on_white_transparent_picture_became_white() {
        // Arrange

        let picture = DynamicImage::ImageRgba8(RgbaImage::new(1, 1));

        // Act

        let actual = on_white(&picture);

        // Assert

        assert_eq!([255, 255, 255], actual.to_rgb8().get_pixel(0, 0).0);
    }
}
