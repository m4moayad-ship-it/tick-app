/**
 * سلاسل الاعتماد متعددة المستويات. مرآة app.can_approve_level و task_approve.
 * السلسلة أدوار بالترتيب؛ الفارغة = مستوى واحد لأي شخص له task.approve. المالك يعتمد أي مستوى،
 * ولا يعتمد أحد مهمة هو منفذها.
 */
export interface ApprovalState {
  chain: readonly string[];
  /** المستوى الحالي (1 = الأول) */
  level: number;
  assigneeId: string | null;
}

export interface Approver {
  userId: string;
  roleId: string;
  isOwner: boolean;
  canApprove: boolean;
}

export function levelCount(chain: readonly string[]): number {
  return Math.max(chain.length, 1);
}

export function isLastLevel(s: ApprovalState): boolean {
  return s.level >= levelCount(s.chain);
}

/** الدور المطلوب للمستوى الحالي، أو null إذا يكفي أي معتمد */
export function roleForLevel(s: ApprovalState): string | null {
  return s.chain.length ? (s.chain[s.level - 1] ?? null) : null;
}

export function canApprove(s: ApprovalState, who: Approver): boolean {
  if (!who.canApprove || s.assigneeId === who.userId || s.level < 1) return false;
  const role = roleForLevel(s);
  return role === null || who.isOwner || who.roleId === role;
}
