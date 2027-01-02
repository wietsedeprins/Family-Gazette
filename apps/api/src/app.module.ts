import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminController } from './admin/admin.controller.js';
import { AdminListService } from './admin/admin-list.service.js';
import { AdminOverviewService } from './admin/admin-overview.service.js';
import { QueueMonitor } from './admin/queue-monitor.js';
import { SupportController, SupportVisitController } from './admin/support.controller.js';
import { SupportService } from './admin/support.service.js';
import { AssistanceQueue } from './assistance/assistance-queue.js';
import { LayoutController } from './assistance/layout.controller.js';
import { LayoutService } from './assistance/layout.service.js';
import { TranslationController } from './assistance/translation.controller.js';
import { TranslationService } from './assistance/translation.service.js';
import { BillingAccessService } from './billing/billing-access.service.js';
import { EntitlementService } from './billing/entitlement.service.js';
import { GiftController } from './billing/gift.controller.js';
import { GiftService } from './billing/gift.service.js';
import {
  MockPaymentController,
  PaymentWebhookController,
} from './billing/payment-webhook.controller.js';
import { PaymentService } from './billing/payment.service.js';
import { SubscriptionController } from './billing/subscription.controller.js';
import { SubscriptionService } from './billing/subscription.service.js';
import { WithdrawalController } from './billing/withdrawal.controller.js';
import { WithdrawalService } from './billing/withdrawal.service.js';
import { BirthdayService } from './calendar/birthday.service.js';
import { CalendarController } from './calendar/calendar.controller.js';
import { ClosingService } from './calendar/closing.service.js';
import { ChatController } from './chat/chat.controller.js';
import { ChatEvents } from './chat/chat-events.js';
import { ChatModerationController } from './chat/chat-moderation.controller.js';
import { ChatModerationService } from './chat/chat-moderation.service.js';
import { ChatService } from './chat/chat.service.js';
import { InvitationMailer } from './common/invitation-mailer.js';
import { PlatformGuard } from './common/platform.guard.js';
import { RateLimiter } from './common/rate-limiter.js';
import { ContactController } from './contact/contact.controller.js';
import { ContactService } from './contact/contact.service.js';
import { MediaController } from './content/media.controller.js';
import { MediaQueue } from './content/media-queue.js';
import { MediaService } from './content/media.service.js';
import { MessageController } from './content/message.controller.js';
import { MessageService } from './content/message.service.js';
import { FamilyController } from './families/family.controller.js';
import { FamilyInvitationController } from './families/family-invitation.controller.js';
import { FamilyInvitationService } from './families/family-invitation.service.js';
import { FamilyMemberService } from './families/family-member.service.js';
import { FamilyService } from './families/family.service.js';
import { RecipientController } from './families/recipient.controller.js';
import { RecipientService } from './families/recipient.service.js';
import { HealthController } from './health/health.controller.js';
import { HealthService } from './health/health.service.js';
import { Metrics, MetricsController } from './health/metrics.js';
import { AccessTokens } from './identity/access-tokens.js';
import { AccountMailService } from './identity/account-mail.service.js';
import { AuthGuard } from './identity/auth.guard.js';
import { IdentityController } from './identity/identity.controller.js';
import { IdentityService } from './identity/identity.service.js';
import { SessionService } from './identity/session.service.js';
import { InfrastructureModule } from './infrastructure.js';
import { FamilyLinkService } from './organizations/family-link.service.js';
import { LinkInvitationController } from './organizations/link-invitation.controller.js';
import { LinkInvitationService } from './organizations/link-invitation.service.js';
import { LinkedResidentController } from './organizations/linked-resident.controller.js';
import { NotificationController } from './notifications/notification.controller.js';
import { NotificationService } from './notifications/notification.service.js';
import { OrganizationAccessService } from './organizations/organization-access.js';
import { OrganizationController } from './organizations/organization.controller.js';
import { OrganizationService } from './organizations/organization.service.js';
import { ResidentController } from './organizations/resident.controller.js';
import { ResidentService } from './organizations/resident.service.js';
import { StaffController } from './organizations/staff.controller.js';
import { StaffService } from './organizations/staff.service.js';
import { PrintOrderController } from './printing/print-order.controller.js';
import { PrintOrderService } from './printing/print-order.service.js';
import { PrintQueue } from './printing/print-queue.js';
import { PrintWebhookController } from './printing/print-webhook.controller.js';
import { ProductionController } from './printing/production.controller.js';
import { ProductionService } from './printing/production.service.js';
import { DataQueue } from './privacy/data-queue.js';
import { PrivacyController } from './privacy/privacy.controller.js';
import { PrivacyService } from './privacy/privacy.service.js';
import { EditionComposer } from './publication/edition-composer.js';
import { EditionController } from './publication/edition.controller.js';
import { EditionService } from './publication/edition.service.js';
import { PublicationQueue } from './publication/publication-queue.js';
import {
  StatisticsController,
  StatisticsReportController,
} from './statistics/statistics.controller.js';
import { StatisticsReportService } from './statistics/statistics-report.service.js';
import { StatisticsService } from './statistics/statistics.service.js';
import { InvitationService } from './tenancy/invitation.service.js';
import { MembershipService } from './tenancy/membership.service.js';
import { TenancyController } from './tenancy/tenancy.controller.js';
import { TenantService } from './tenancy/tenant.service.js';

@Module({
  providers: [RateLimiter, InvitationMailer, EntitlementService, PlatformGuard],
  exports: [RateLimiter, InvitationMailer, EntitlementService, PlatformGuard],
})
class CommonModule {}

@Module({
  imports: [CommonModule],
  controllers: [IdentityController],
  providers: [
    AccessTokens,
    SessionService,
    IdentityService,
    AccountMailService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
class IdentityModule {}

@Module({
  imports: [CommonModule],
  controllers: [TenancyController],
  providers: [MembershipService, TenantService, InvitationService],
  exports: [MembershipService],
})
class TenancyModule {}

@Module({
  imports: [CommonModule, TenancyModule],
  controllers: [FamilyController, FamilyInvitationController, RecipientController],
  providers: [FamilyService, FamilyMemberService, FamilyInvitationService, RecipientService],
  exports: [FamilyMemberService],
})
class FamiliesModule {}

@Module({
  imports: [CommonModule, FamiliesModule],
  controllers: [MessageController, MediaController],
  providers: [MessageService, MediaService, MediaQueue],
  exports: [MediaService, MessageService],
})
class ContentModule {}

@Module({
  imports: [CommonModule, FamiliesModule, ContentModule],
  controllers: [TranslationController, LayoutController],
  providers: [TranslationService, LayoutService, AssistanceQueue],
  exports: [LayoutService],
})
class AssistanceModule {}

@Module({
  imports: [CommonModule, FamiliesModule, AssistanceModule],
  controllers: [EditionController],
  providers: [EditionService, EditionComposer, PublicationQueue],
})
class PublicationModule {}

@Module({
  imports: [CommonModule, FamiliesModule],
  controllers: [PrintOrderController, ProductionController, PrintWebhookController],
  providers: [PrintOrderService, ProductionService, PrintQueue],
})
class PrintingModule {}

@Module({
  imports: [CommonModule],
  controllers: [
    SubscriptionController,
    GiftController,
    PaymentWebhookController,
    MockPaymentController,
    WithdrawalController,
  ],
  providers: [
    BillingAccessService,
    PaymentService,
    SubscriptionService,
    GiftService,
    WithdrawalService,
  ],
})
class BillingModule {}

@Module({
  imports: [CommonModule, FamiliesModule, ContentModule],
  controllers: [ChatController, ChatModerationController],
  providers: [ChatService, ChatModerationService, ChatEvents],
})
class ChatModule {}

@Module({
  imports: [CommonModule, FamiliesModule],
  controllers: [
    OrganizationController,
    StaffController,
    ResidentController,
    LinkInvitationController,
    LinkedResidentController,
  ],
  providers: [
    OrganizationAccessService,
    OrganizationService,
    ResidentService,
    FamilyLinkService,
    LinkInvitationService,
    StaffService,
  ],
})
class OrganizationsModule {}

@Module({
  imports: [CommonModule, FamiliesModule],
  controllers: [AdminController, SupportController, SupportVisitController],
  providers: [AdminOverviewService, AdminListService, SupportService, QueueMonitor],
})
class AdminModule {}

@Module({
  imports: [CommonModule],
  controllers: [PrivacyController],
  providers: [PrivacyService, DataQueue],
})
class PrivacyModule {}

@Module({
  imports: [CommonModule, FamiliesModule],
  controllers: [CalendarController],
  providers: [BirthdayService, ClosingService],
})
class CalendarModule {}

@Module({
  controllers: [NotificationController],
  providers: [NotificationService],
})
class NotificationsModule {}

@Module({
  imports: [CommonModule],
  controllers: [StatisticsController, StatisticsReportController],
  providers: [StatisticsService, StatisticsReportService],
})
class StatisticsModule {}

@Module({
  imports: [CommonModule],
  controllers: [ContactController],
  providers: [ContactService],
})
class ContactModule {}

@Module({
  imports: [
    InfrastructureModule,
    IdentityModule,
    TenancyModule,
    FamiliesModule,
    ContentModule,
    AssistanceModule,
    PublicationModule,
    PrintingModule,
    BillingModule,
    ChatModule,
    OrganizationsModule,
    AdminModule,
    PrivacyModule,
    CalendarModule,
    NotificationsModule,
    StatisticsModule,
    ContactModule,
  ],
  controllers: [HealthController, MetricsController],
  providers: [HealthService, Metrics],
})
export class AppModule {}
