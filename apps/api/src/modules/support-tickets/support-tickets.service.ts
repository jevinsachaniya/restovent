import { Injectable, NotFoundException } from '@nestjs/common';
import { TicketPriority, TicketStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  CreateSupportTicketDto,
  ReplySupportTicketDto,
  UpdateSupportTicketDto,
} from './dto/support-tickets.dto.js';

const SLA_HOURS = 48;

function computeSlaFields(createdAt: Date, status: TicketStatus) {
  const slaDeadline = new Date(
    createdAt.getTime() + SLA_HOURS * 60 * 60 * 1000,
  );
  const isResolvedOrClosed =
    status === TicketStatus.RESOLVED || status === TicketStatus.CLOSED;
  const remainingMs = slaDeadline.getTime() - Date.now();
  return {
    slaDeadlineAt: slaDeadline.toISOString(),
    slaHours: SLA_HOURS,
    isOverdue: !isResolvedOrClosed && remainingMs < 0,
  };
}

@Injectable()
export class SupportTicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly notifications: NotificationsService,
  ) {}

  async listForRestaurant(restaurantId: string) {
    const tickets = await this.prisma.supportTicket.findMany({
      where: { restaurantId },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        messages: {
          where: { isInternal: false },
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, fullName: true, scope: true } },
          },
        },
      },
    });

    return tickets.map((t) => ({
      ...t,
      ...computeSlaFields(t.createdAt, t.status),
    }));
  }

  async getForRestaurant(restaurantId: string, ticketId: string) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id: ticketId, restaurantId },
      include: {
        messages: {
          where: { isInternal: false },
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, fullName: true, scope: true } },
          },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException('Support ticket not found');
    }

    return {
      ...ticket,
      ...computeSlaFields(ticket.createdAt, ticket.status),
    };
  }

  async createTicket(
    restaurantId: string,
    actorUserId: string,
    dto: CreateSupportTicketDto,
    ipAddress?: string,
  ) {
    const created = await this.prisma.supportTicket.create({
      data: {
        restaurantId,
        createdById: actorUserId,
        subject: dto.subject.trim(),
        priority: dto.priority ?? TicketPriority.MEDIUM,
        status: TicketStatus.OPEN,
        messages: {
          create: {
            senderId: actorUserId,
            message: dto.message.trim(),
            isInternal: false,
          },
        },
      },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, fullName: true, scope: true } },
          },
        },
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'SUPPORT_TICKET_CREATED',
      entityType: 'SupportTicket',
      entityId: created.id,
      afterState: {
        subject: created.subject,
        priority: created.priority,
        status: created.status,
      },
      ipAddress,
    });

    return {
      ...created,
      ...computeSlaFields(created.createdAt, created.status),
    };
  }

  async replyAsManager(
    restaurantId: string,
    ticketId: string,
    actorUserId: string,
    dto: ReplySupportTicketDto,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.supportTicket.findFirst({
      where: { id: ticketId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Support ticket not found');
    }

    const nextStatus =
      existing.status === TicketStatus.CLOSED ||
      existing.status === TicketStatus.RESOLVED
        ? TicketStatus.OPEN
        : existing.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.supportMessage.create({
        data: {
          ticketId,
          senderId: actorUserId,
          message: dto.message.trim(),
          isInternal: false,
        },
      });

      return tx.supportTicket.update({
        where: { id: ticketId },
        data: { status: nextStatus },
        include: {
          messages: {
            where: { isInternal: false },
            orderBy: { createdAt: 'asc' },
            include: {
              sender: { select: { id: true, fullName: true, scope: true } },
            },
          },
        },
      });
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'SUPPORT_TICKET_REPLIED_BY_MANAGER',
      entityType: 'SupportTicket',
      entityId: ticketId,
      afterState: { status: updated.status },
      ipAddress,
    });

    return {
      ...updated,
      ...computeSlaFields(updated.createdAt, updated.status),
    };
  }

  async listAllForAdmin(status?: TicketStatus) {
    const tickets = await this.prisma.supportTicket.findMany({
      where: status ? { status } : undefined,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        restaurant: {
          select: { id: true, name: true, slug: true, email: true, phone: true },
        },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, fullName: true, scope: true } },
          },
        },
      },
    });

    return tickets.map((t) => ({
      ...t,
      ...computeSlaFields(t.createdAt, t.status),
    }));
  }

  async getForAdmin(ticketId: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        restaurant: {
          select: { id: true, name: true, slug: true, email: true, phone: true },
        },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, fullName: true, scope: true } },
          },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException('Support ticket not found');
    }

    return {
      ...ticket,
      ...computeSlaFields(ticket.createdAt, ticket.status),
    };
  }

  async updateOrReplyAsAdmin(
    ticketId: string,
    actorUserId: string,
    dto: UpdateSupportTicketDto,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
    });
    if (!existing) {
      throw new NotFoundException('Support ticket not found');
    }

    const trimmedMsg = dto.message?.trim();
    const nextStatus = dto.status ?? existing.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (trimmedMsg) {
        await tx.supportMessage.create({
          data: {
            ticketId,
            senderId: actorUserId,
            message: trimmedMsg,
            isInternal: false,
          },
        });
      }

      return tx.supportTicket.update({
        where: { id: ticketId },
        data: { status: nextStatus },
        include: {
          restaurant: {
            select: {
              id: true,
              name: true,
              slug: true,
              email: true,
              phone: true,
            },
          },
          messages: {
            orderBy: { createdAt: 'asc' },
            include: {
              sender: { select: { id: true, fullName: true, scope: true } },
            },
          },
        },
      });
    });

    await this.auditLog.log({
      restaurantId: existing.restaurantId,
      actorUserId,
      action: 'SUPPORT_TICKET_UPDATED_BY_ADMIN',
      entityType: 'SupportTicket',
      entityId: ticketId,
      beforeState: { status: existing.status },
      afterState: { status: nextStatus, hasReply: Boolean(trimmedMsg) },
      ipAddress,
    });

    void this.notifications.createNotification({
      restaurantId: existing.restaurantId,
      type: 'SUPPORT_TICKET_UPDATED',
      title: `Ticket ${nextStatus} · ${existing.subject}`,
      body: trimmedMsg
        ? `Super Admin replied: ${trimmedMsg.slice(0, 120)}`
        : `Your support ticket status changed to ${nextStatus}`,
    });

    return {
      ...updated,
      ...computeSlaFields(updated.createdAt, updated.status),
    };
  }
}
