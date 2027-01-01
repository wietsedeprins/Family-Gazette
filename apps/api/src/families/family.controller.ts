import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type ChangeFamilyRoleRequest,
  changeFamilyRoleRequestSchema,
  type CreateFamilyRequest,
  createFamilyRequestSchema,
  type Family,
  type FamilyMember,
  type FamilyMemberPage,
  type FamilyPage,
  type LifecycleQuery,
  lifecycleQuerySchema,
  type PageQuery,
  pageQuerySchema,
  type UpdateFamilyRequest,
  updateFamilyRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity } from '../identity/auth.guard.js';
import { CurrentFamily, RequireFamily } from './family.guard.js';
import { type FamilyAccess, FamilyMemberService } from './family-member.service.js';
import { FamilyService } from './family.service.js';

@Controller('families')
export class FamilyController {
  constructor(
    @Inject(FamilyService) private readonly families: FamilyService,
    @Inject(FamilyMemberService) private readonly members: FamilyMemberService,
  ) {}

  @Get()
  list(
    @CurrentIdentity() { user }: Identity,
    @Query(new ZodPipe(lifecycleQuerySchema)) query: LifecycleQuery,
  ): Promise<FamilyPage> {
    return this.families.list(user.id, query);
  }

  @Post()
  create(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(createFamilyRequestSchema)) body: CreateFamilyRequest,
  ): Promise<Family> {
    return this.families.create(user.id, body);
  }

  @Get(':familyId')
  @RequireFamily('family:read')
  get(@CurrentFamily() family: FamilyAccess): Promise<Family> {
    return this.families.get(family);
  }

  @Patch(':familyId')
  @RequireFamily('family:manage')
  update(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(updateFamilyRequestSchema)) body: UpdateFamilyRequest,
  ): Promise<Family> {
    return this.families.update(family, body);
  }

  @Get(':familyId/members')
  @RequireFamily('members:read')
  listMembers(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<FamilyMemberPage> {
    return this.members.list(family, query);
  }

  @Patch(':familyId/members/:memberId')
  @RequireFamily('members:manage')
  changeRole(
    @CurrentFamily() family: FamilyAccess,
    @Param('memberId') memberId: string,
    @Body(new ZodPipe(changeFamilyRoleRequestSchema)) body: ChangeFamilyRoleRequest,
  ): Promise<FamilyMember> {
    return this.members.changeRole(family, memberId, body.role);
  }

  /** Open to every member, because everybody may leave; the service checks who may remove whom. */
  @Delete(':familyId/members/:memberId')
  @HttpCode(204)
  @RequireFamily('family:read')
  removeMember(
    @CurrentFamily() family: FamilyAccess,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    return this.members.remove(family, memberId);
  }
}
