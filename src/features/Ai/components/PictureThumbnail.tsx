import { Image, UnstyledButton } from "@mantine/core";
import { openImageLightbox } from "../../../components/Editor/plugins/ImagePlugin/imageLightbox";
import { assetSrc, assetUrl } from "../../../utils/assetUrl";

interface PictureThumbnailProps {
	assetId: string;
	size: string;
}

/** A picture cut to a square, which a click shows whole. */
function PictureThumbnail({ assetId, size }: PictureThumbnailProps) {
	return (
		<UnstyledButton
			display="block"
			aria-label="View picture"
			onClick={() => openImageLightbox(assetSrc(assetId), "Picture")}>
			<Image
				src={assetUrl(assetId)}
				alt=""
				w={size}
				h={size}
				fit="cover"
				radius="sm"
				bg="var(--mantine-color-default)"
			/>
		</UnstyledButton>
	);
}

export default PictureThumbnail;
