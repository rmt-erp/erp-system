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
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "libs/shared/permissions";

@ApiTags("Brands")
@ApiBearerAuth()
@Controller("brands")
export class BrandController {
  constructor(private readonly brandService: BrandService) {}

  @Post()
  @ApiOperation({ summary: "Create a new brand" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  createBrand(@Body() createBrandDto: CreateBrandDto) {
    return this.brandService.createBrand(createBrandDto);
  }

  @Get()
  @ApiOperation({ summary: "Get all brands" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.VIEW)
  getBrands() {
    return this.brandService.getBrands();
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a brand by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.VIEW)
  getBrandById(@Param("id") id: string) {
    return this.brandService.getBrandById(id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update a brand by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  updateBrand(@Param("id") id: string, @Body() updateBrandDto: UpdateBrandDto) {
    return this.brandService.updateBrand(id, updateBrandDto);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete a brand by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  deleteBrand(@Param("id") id: string) {
    return this.brandService.deleteBrand(id);
  }

  @Patch(":id/status")
  @ApiOperation({ summary: "Set a brand as active or inactive" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  setBrandActiveStatus(
    @Param("id") id: string,
    @Body("isActive") isActive: boolean,
  ) {
    return this.brandService.setBrandActiveStatus(id, isActive);
  }
}
