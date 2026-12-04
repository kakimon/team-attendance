// Top page table 「役割ごとにできること」. Each row matches the server rules (database functions):
//  - events (create / edit / delete), join link (reissue / stop / reopen): owner or co-admin (is_team_admin, can_manage_join)
//  - appoint / remove co-admins, stop / remove members, owner change, team deletion: owner only
//  - events and answers are visible to every member of the team (is_team_member)
//  - answers: only for oneself and the family one registered (is_guardian), whatever the role
export const ROLES = [
  { key: 'owner', label: 'オーナー', head: ['オーナー'], text: 'チーム全体を管理する人' },
  { key: 'admin', label: '共同管理者', head: ['共同', '管理者'], text: 'オーナーから任命され、予定などを管理する人' },
  { key: 'member', label: 'メンバー', head: ['メンバー'], text: '予定を確認し、出欠を回答する人' },
] as const
export const ROLE_ROWS: { label: string; note?: boolean; can: [boolean, boolean, boolean] }[] = [
  { label: '予定の登録・編集・削除', can: [true, true, false] },
  { label: '予定・出欠の確認', can: [true, true, true] },
  { label: '自分・家族の出欠回答', note: true, can: [true, true, true] },
  { label: '参加用URLの管理', can: [true, true, false] },
  { label: '共同管理者の任命・解除', can: [true, false, false] },
  { label: 'メンバーの停止・除外', can: [true, false, false] },
  { label: 'オーナー交代・チーム削除', can: [true, false, false] },
]
