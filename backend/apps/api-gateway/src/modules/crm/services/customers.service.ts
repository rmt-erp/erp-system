import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer, CustomerSegment, LoyaltyTier } from '../entities/customer.entity';
import { CustomerFamilyMember } from '../entities/customer-family-member.entity';
import { CreateCustomerDto, UpdateCustomerDto, CustomerFilterDto } from '../dto/customer.dto';
import { generateSequenceNumber } from '@app/common';

@Injectable()
export class CustomersService {
    constructor(
        @InjectRepository(Customer)
        private readonly customerRepository: Repository<Customer>,
        @InjectRepository(CustomerFamilyMember)
        private readonly familyMemberRepository: Repository<CustomerFamilyMember>,
    ) { }

    async create(createCustomerDto: CreateCustomerDto, userId?: string): Promise<Customer> {
        const customerNumber = await generateSequenceNumber('CU');

        const customer = this.customerRepository.create({
            ...createCustomerDto,
            customerNumber,
            createdBy: userId,
        });

        return this.customerRepository.save(customer);
    }

    async findAll(filterDto: CustomerFilterDto) {
        const {
            segment,
            loyaltyTier,
            search,
            isActive,
            page = 1,
            limit = 20
        } = filterDto;

        const queryBuilder = this.customerRepository.createQueryBuilder('customer');

        if (segment) {
            queryBuilder.andWhere('customer.segment = :segment', { segment });
        }

        if (loyaltyTier) {
            queryBuilder.andWhere('customer.loyaltyTier = :loyaltyTier', { loyaltyTier });
        }

        if (isActive !== undefined) {
            queryBuilder.andWhere('customer.isActive = :isActive', { isActive });
        }

        if (search) {
            queryBuilder.andWhere(
                '(customer.firstName ILIKE :search OR customer.lastName ILIKE :search OR customer.email ILIKE :search OR customer.phone ILIKE :search)',
                { search: `%${search}%` }
            );
        }

        queryBuilder
            .orderBy('customer.createdAt', 'DESC')
            .skip((page - 1) * limit)
            .take(limit);

        const [data, total] = await queryBuilder.getManyAndCount();

        return {
            data,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    async findOne(id: string): Promise<Customer> {
        const customer = await this.customerRepository.findOne({
            where: { id },
            relations: ['familyMembers', 'documents'],
        });
        if (!customer) {
            throw new NotFoundException(`Customer with ID ${id} not found`);
        }
        return customer;
    }

    async update(id: string, updateCustomerDto: UpdateCustomerDto): Promise<Customer> {
        const customer = await this.findOne(id);
        Object.assign(customer, updateCustomerDto);
        return this.customerRepository.save(customer);
    }

    async remove(id: string): Promise<void> {
        const customer = await this.findOne(id);
        await this.customerRepository.remove(customer);
    }

    async addFamilyMember(customerId: string, memberData: Partial<CustomerFamilyMember>): Promise<CustomerFamilyMember> {
        await this.findOne(customerId);

        const member = this.familyMemberRepository.create({
            ...memberData,
            customerId,
        });

        return this.familyMemberRepository.save(member);
    }

    async updateLoyaltyPoints(customerId: string, points: number): Promise<Customer> {
        const customer = await this.findOne(customerId);
        customer.loyaltyPoints += points;

        // Auto-upgrade tier based on points
        if (customer.loyaltyPoints >= 10000) {
            customer.loyaltyTier = LoyaltyTier.PLATINUM;
        } else if (customer.loyaltyPoints >= 5000) {
            customer.loyaltyTier = LoyaltyTier.GOLD;
        } else if (customer.loyaltyPoints >= 2000) {
            customer.loyaltyTier = LoyaltyTier.SILVER;
        }

        return this.customerRepository.save(customer);
    }

    async updateSegment(customerId: string, segment: CustomerSegment): Promise<Customer> {
        const customer = await this.findOne(customerId);
        customer.segment = segment;
        return this.customerRepository.save(customer);
    }

    async getCustomerStats() {
        const bySegment = await this.customerRepository
            .createQueryBuilder('customer')
            .select('customer.segment', 'segment')
            .addSelect('COUNT(*)', 'count')
            .groupBy('customer.segment')
            .getRawMany();

        const byTier = await this.customerRepository
            .createQueryBuilder('customer')
            .select('customer.loyaltyTier', 'tier')
            .addSelect('COUNT(*)', 'count')
            .groupBy('customer.loyaltyTier')
            .getRawMany();

        return { bySegment, byTier };
    }
}
