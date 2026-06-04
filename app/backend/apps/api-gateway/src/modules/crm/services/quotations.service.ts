import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Quotation, QuotationStatus } from '../entities/quotation.entity';
import { QuotationItem } from '../entities/quotation-item.entity';
import { CreateQuotationDto, UpdateQuotationDto } from '../dto/quotation.dto';
import { generateSequenceNumber } from '@app/common';

@Injectable()
export class QuotationsService {
    constructor(
        @InjectRepository(Quotation)
        private readonly quotationRepository: Repository<Quotation>,
        @InjectRepository(QuotationItem)
        private readonly itemRepository: Repository<QuotationItem>,
    ) { }

    async create(createQuotationDto: CreateQuotationDto, userId?: string): Promise<Quotation> {
        const quotationNumber = await generateSequenceNumber('QT');

        const { items, ...quotationData } = createQuotationDto;

        const quotation = this.quotationRepository.create({
            ...quotationData,
            quotationNumber,
            createdBy: userId,
        });

        const savedQuotation = await this.quotationRepository.save(quotation);

        if (items && items.length > 0) {
            const quotationItems = items.map((item, index) =>
                this.itemRepository.create({
                    ...item,
                    quotationId: savedQuotation.id,
                    sequence: index,
                })
            );
            await this.itemRepository.save(quotationItems);
        }

        return this.findOne(savedQuotation.id);
    }

    async findAll(filterDto: any) {
        const { status, customerId, leadId, page = 1, limit = 20 } = filterDto;

        const queryBuilder = this.quotationRepository
            .createQueryBuilder('quotation')
            .leftJoinAndSelect('quotation.items', 'items');

        if (status) {
            queryBuilder.andWhere('quotation.status = :status', { status });
        }

        if (customerId) {
            queryBuilder.andWhere('quotation.customerId = :customerId', { customerId });
        }

        if (leadId) {
            queryBuilder.andWhere('quotation.leadId = :leadId', { leadId });
        }

        queryBuilder
            .orderBy('quotation.createdAt', 'DESC')
            .skip((page - 1) * limit)
            .take(limit);

        const [data, total] = await queryBuilder.getManyAndCount();

        return {
            data,
            meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
        };
    }

    async findOne(id: string): Promise<Quotation> {
        const quotation = await this.quotationRepository.findOne({
            where: { id },
            relations: ['items'],
        });
        if (!quotation) {
            throw new NotFoundException(`Quotation with ID ${id} not found`);
        }
        return quotation;
    }

    async update(id: string, updateQuotationDto: UpdateQuotationDto): Promise<Quotation> {
        const quotation = await this.findOne(id);
        Object.assign(quotation, updateQuotationDto);
        return this.quotationRepository.save(quotation);
    }

    async updateStatus(id: string, status: QuotationStatus): Promise<Quotation> {
        const quotation = await this.findOne(id);
        quotation.status = status;

        if (status === QuotationStatus.SENT) {
            quotation.sentAt = new Date();
        } else if (status === QuotationStatus.VIEWED) {
            quotation.viewedAt = new Date();
        }

        return this.quotationRepository.save(quotation);
    }

    async createNewVersion(id: string, userId?: string): Promise<Quotation> {
        const original = await this.findOne(id);
        const quotationNumber = await generateSequenceNumber('QT');

        const newQuotation = this.quotationRepository.create({
            ...original,
            id: undefined,
            quotationNumber,
            version: original.version + 1,
            parentQuotationId: original.id,
            status: QuotationStatus.DRAFT,
            createdBy: userId,
            createdAt: undefined,
            updatedAt: undefined,
        });

        return this.quotationRepository.save(newQuotation);
    }

    async convertToBooking(id: string, bookingId: string): Promise<Quotation> {
        const quotation = await this.findOne(id);
        quotation.status = QuotationStatus.CONVERTED;
        quotation.convertedToBookingId = bookingId;
        quotation.convertedAt = new Date();
        return this.quotationRepository.save(quotation);
    }
}
