import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  ItineraryComment, ItineraryCommentMessage, ItineraryCommentItemType,
} from '../entities/itinerary-comment.entity';
import {
  CreateItineraryCommentDto, ItineraryCommentTargetDto,
  ResolveItineraryCommentDto, ReopenItineraryCommentDto,
} from '../dto/itinerary-comment.dto';
import { RequestUser } from './itinerary.service';

@Injectable()
export class ItineraryCommentService {
  constructor(
    @InjectRepository(ItineraryComment)
    private readonly repo: Repository<ItineraryComment>,
  ) {}

  private displayName(currentUser?: RequestUser | null): string | null {
    if (!currentUser) return null;
    const name = [currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ').trim();
    return name || currentUser.email || null;
  }

  // Normalizes a target into the sentinel-filled shape the unique index
  // relies on — see the NOTE on the entity for why NULLs can't be used
  // here. Also validates that the target shape matches its targetType.
  private normalizeTarget(target: ItineraryCommentTargetDto): {
    targetType: 'day' | 'costing_item';
    dayNumber: number;
    itemType: ItineraryCommentItemType | '';
    itemKey: string;
  } {
    if (target.targetType === 'day') {
      if (!target.dayNumber || target.dayNumber < 1) {
        throw new BadRequestException('dayNumber is required for a day comment');
      }
      return { targetType: 'day', dayNumber: target.dayNumber, itemType: '', itemKey: '' };
    }
    if (!target.itemType || !target.itemKey) {
      throw new BadRequestException('itemType and itemKey are required for a costing item comment');
    }
    return { targetType: 'costing_item', dayNumber: 0, itemType: target.itemType, itemKey: target.itemKey };
  }

  /** Every comment thread on this itinerary — the frontend groups these by day/item itself. */
  async listForItinerary(itineraryId: string): Promise<ItineraryComment[]> {
    return this.repo.find({
      where: { itineraryId },
      order: { updatedAt: 'DESC' },
    });
  }

  /** True if any thread on this itinerary is still open — gates Verify & Lock. */
  async hasUnresolved(itineraryId: string): Promise<boolean> {
    const count = await this.repo.count({ where: { itineraryId, status: 'open' } });
    return count > 0;
  }

  async countUnresolved(itineraryId: string): Promise<number> {
    return this.repo.count({ where: { itineraryId, status: 'open' } });
  }

  /**
   * Adds a comment, creating the thread on first use. Posting a new
   * comment to an already-resolved thread reopens it (a fresh comment
   * means there's something to look at again) — the icon flips back to
   * red automatically since it's driven by `status`.
   */
  async addComment(
    itineraryId: string,
    dto: CreateItineraryCommentDto,
    currentUser?: RequestUser,
  ): Promise<ItineraryComment> {
    const { targetType, dayNumber, itemType, itemKey } = this.normalizeTarget(dto);

    let thread = await this.repo.findOne({
      where: { itineraryId, targetType, dayNumber, itemType, itemKey },
    });

    const message: ItineraryCommentMessage = {
      id: randomUUID(),
      authorId: currentUser?.id ?? null,
      authorName: this.displayName(currentUser),
      text: dto.text.trim(),
      type: 'comment',
      createdAt: new Date().toISOString(),
    };

    if (!thread) {
      thread = this.repo.create({
        itineraryId,
        targetType,
        dayNumber,
        itemType,
        itemKey,
        itemLabel: dto.itemLabel ?? null,
        status: 'open',
        messages: [message],
        createdBy: currentUser?.id ?? null,
        createdByName: this.displayName(currentUser),
      });
    } else {
      const wasResolved = thread.status === 'resolved';
      thread.messages = [...(thread.messages ?? []), message];
      if (wasResolved) {
        thread.messages.push({
          id: randomUUID(),
          authorId: currentUser?.id ?? null,
          authorName: this.displayName(currentUser),
          text: 'Reopened automatically — new comment added.',
          type: 'reopened',
          createdAt: new Date().toISOString(),
        });
      }
      thread.status = 'open';
      thread.resolvedBy = null;
      thread.resolvedByName = null;
      thread.resolvedAt = null;
      // Keep the most recent label the caller sent (a merged costing row's
      // display label can change as the underlying selections change).
      if (dto.itemLabel) thread.itemLabel = dto.itemLabel;
    }

    return this.repo.save(thread);
  }

  async resolve(
    itineraryId: string,
    commentId: string,
    dto: ResolveItineraryCommentDto,
    currentUser?: RequestUser,
  ): Promise<ItineraryComment> {
    const thread = await this.findOwned(itineraryId, commentId);
    if (thread.status === 'resolved') {
      throw new BadRequestException('This issue is already resolved');
    }
    const now = new Date();
    thread.messages = [
      ...(thread.messages ?? []),
      {
        id: randomUUID(),
        authorId: currentUser?.id ?? null,
        authorName: this.displayName(currentUser),
        text: dto.note?.trim() || 'Marked as resolved.',
        type: 'resolved',
        createdAt: now.toISOString(),
      },
    ];
    thread.status = 'resolved';
    thread.resolvedBy = currentUser?.id ?? null;
    thread.resolvedByName = this.displayName(currentUser);
    thread.resolvedAt = now;
    return this.repo.save(thread);
  }

  async reopen(
    itineraryId: string,
    commentId: string,
    dto: ReopenItineraryCommentDto,
    currentUser?: RequestUser,
  ): Promise<ItineraryComment> {
    const thread = await this.findOwned(itineraryId, commentId);
    if (thread.status === 'open') {
      throw new BadRequestException('This issue is already open');
    }
    thread.messages = [
      ...(thread.messages ?? []),
      {
        id: randomUUID(),
        authorId: currentUser?.id ?? null,
        authorName: this.displayName(currentUser),
        text: dto.note?.trim() || 'Reopened.',
        type: 'reopened',
        createdAt: new Date().toISOString(),
      },
    ];
    thread.status = 'open';
    thread.resolvedBy = null;
    thread.resolvedByName = null;
    thread.resolvedAt = null;
    return this.repo.save(thread);
  }

  private async findOwned(itineraryId: string, commentId: string): Promise<ItineraryComment> {
    const thread = await this.repo.findOne({ where: { id: commentId, itineraryId } });
    if (!thread) throw new NotFoundException('Comment thread not found');
    return thread;
  }
}