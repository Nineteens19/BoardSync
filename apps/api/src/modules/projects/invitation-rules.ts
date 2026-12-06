export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED';
export type InvitationTransitionAction = 'ACCEPT' | 'DECLINE' | 'REVOKE' | 'EXPIRE';

export interface InvitationStateSnapshot {
  status: InvitationStatus;
  expiresAt: Date;
  inviteeUserId: string;
}

export interface TransitionDecision {
  allowed: boolean;
  nextStatus?: InvitationStatus;
  reason?: string;
}

/**
 * Pure state machine governing Project Invitation transitions (US-23, PROP-INV-01).
 */
export function evaluateInvitationTransition(
  invitation: InvitationStateSnapshot,
  action: InvitationTransitionAction,
  actorUserId: string,
  now: Date = new Date(),
): TransitionDecision {
  if (invitation.status !== 'PENDING') {
    return {
      allowed: false,
      reason: `Invitation is already in terminal state "${invitation.status}".`,
    };
  }

  const isExpired = invitation.expiresAt.getTime() <= now.getTime();
  if (action === 'EXPIRE') {
    return isExpired
      ? { allowed: true, nextStatus: 'EXPIRED' }
      : { allowed: false, reason: 'Invitation has not expired yet.' };
  }

  if (action === 'REVOKE') {
    return { allowed: true, nextStatus: 'REVOKED' };
  }

  // ACCEPT / DECLINE can only be executed by the invitee on a non-expired PENDING invitation
  if (actorUserId !== invitation.inviteeUserId) {
    return { allowed: false, reason: 'Only the invited user can respond to this invitation.' };
  }

  if (isExpired) {
    return { allowed: false, reason: 'Invitation has expired.' };
  }

  return {
    allowed: true,
    nextStatus: action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED',
  };
}
