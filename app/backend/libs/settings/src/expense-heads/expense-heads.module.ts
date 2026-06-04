import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExpenseHead } from './entities/expense-heads.entity';
import { ExpenseHeadService } from './expense-heads.service';
import { ExpenseHeadController } from './expense-heads.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ExpenseHead])],
  providers: [ExpenseHeadService],
  controllers: [ExpenseHeadController],
  exports: [ExpenseHeadService],
})
export class ExpenseHeadModule {}