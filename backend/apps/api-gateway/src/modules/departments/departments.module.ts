import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Department } from './entities/department.entity';
import { DepartmentsController } from './departments.controller';
import { DepartmentsService } from './departments.service';

@Module({
  imports: [TypeOrmModule.forFeature([Department])],
  controllers: [DepartmentsController],
  providers: [DepartmentsService],
  // Exported so the Users module (once department_id lands on the User
  // entity — see DEPARTMENT_USER_INTEGRATION.md) can inject
  // DepartmentsService to validate a departmentId on user create/update
  // and to enrich the /users response with each user's department.
  exports: [DepartmentsService],
})
export class DepartmentsModule {}