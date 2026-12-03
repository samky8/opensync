export type HoursChannelHealth = {
  id: 'website' | 'google';
  label: string;
  status: 'consistent' | 'inconsistent' | 'error';
  message: string;
  fixTab?: 'hours' | 'integrations';
};

export type SystemHealth = {
  status: 'pending' | 'healthy' | 'issues';
  checkedAt: string | null;
  nextManualAt: string | null;
  channels: HoursChannelHealth[];
};

export const pendingSystemHealth: SystemHealth = {
  status: 'pending',
  checkedAt: null,
  nextManualAt: null,
  channels: [],
};
