import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Booking } from '../entities/booking.entity';

/**
 * Reads and rewrites a booking's budget data with the row locked, so an autosave, an edit request and an approval
 * arriving together cannot overwrite each other.
 */
export async function updateBudgetData<T>(
  repo: Repository<Booking>,
  bookingId: string,
  change: (data: Record<string, any>) => T | Promise<T>,
): Promise<T> {
  return repo.manager.transaction(async (em) => {
    const row = await em
      .getRepository(Booking)
      .createQueryBuilder('b')
      .select(['b.id', 'b.budgetData'])
      .where('b.id = :id', { id: bookingId })
      .setLock('pessimistic_write')
      .getOne();
    if (!row) throw new NotFoundException('Booking not found');
    const data: Record<string, any> = { ...((row.budgetData ?? {}) as Record<string, any>) };
    const result = await change(data);
    await em.getRepository(Booking).update(bookingId, {
      budgetData: (Object.keys(data).length ? data : null) as any,
    });
    return result;
  });
}