export interface AppSettings {
  id: number;
  app_name: string;
  is_maintenance: boolean;
  maintenance_message: string;
  default_max_minutes: number;
  admin_pin: string;
  updated_at: string;
}

export interface Teacher {
  id: string;
  name: string;
  subject: string;
  pin: string;
  is_active: boolean;
  created_at: string;
}

export interface Meeting {
  id: string;
  teacher_id: string;
  teacher_name: string;
  subject: string;
  title: string;
  is_live: boolean;
  started_at: string;
  ended_at: string | null;
  duration_minutes: number;
  max_duration_minutes: number;
  current_viewers: number;
  peak_viewers: number;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  is_active: boolean;
  created_at: string;
}
