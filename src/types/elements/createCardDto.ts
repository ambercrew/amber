import { CardContent } from "./cardContent";
import { CreateMetaDto } from "./createMetaDto";

export interface CreateCardDto {
	id: string;
	meta: CreateMetaDto;
	content: CardContent;
}
