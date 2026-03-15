import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from "@nestjs/common";
import { BrandService } from "../services/brand.service";
import { CreateBrandDto, UpdateBrandDto } from "../dto/brand.dto";

@Controller("brands")
export class BrandController {
  constructor(private readonly brandService: BrandService) {}

  @Post()
  createBrand(@Body() createBrandDto: CreateBrandDto) {
    return this.brandService.createBrand(createBrandDto);
  }

  @Get()
  getBrands() {
    return this.brandService.getBrands();
  }

  @Get(":id")
  getBrandById(@Param("id") id: string) {
    return this.brandService.getBrandById(id);
  }

  @Patch(":id")
  updateBrand(
    @Param("id") id: string,
    @Body() updateBrandDto: UpdateBrandDto,
  ) {
    return this.brandService.updateBrand(id, updateBrandDto);
  }

  @Delete(":id")
  deleteBrand(@Param("id") id: string) {
    return this.brandService.deleteBrand(id);
  }

  @Patch(":id/status")
  setBrandActiveStatus(
    @Param("id") id: string,
    @Body("isActive") isActive: boolean,
  ) {
    return this.brandService.setBrandActiveStatus(id, isActive);
  }
}
