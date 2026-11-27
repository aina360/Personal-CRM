import type { ReportPlatform, ReportStatus, ReportType, ServiceStatus, WeeklyPattern } from "@/lib/monthly-report";

export interface PostLine {
  platform: ReportPlatform;
  type: ReportType;
  status: ReportStatus;
  postLink: string | null;
  views: number;
  reach: number;
  likes: number;
  followers: number;
  leads: number;
}

export interface ReportEntry {
  id: string;
  clientId: string;
  clientName: string;
  date: string;
  title: string;
  script: string | null;
  caption: string | null;
  pages: number | null;
  editDueDate: string | null;
  postedOn: string | null;
  postingTime: string | null;
  videoLink: string | null;
  notes: string | null;
  updatedByName: string | null;
  posts: PostLine[];
}

export interface ContentPlan {
  startDate: string | null;
  weeklyPattern: WeeklyPattern;
  postingTime: string | null;
  platforms: ReportPlatform[];
  editDueDaysBefore: number;
  serviceStatus: ServiceStatus;
}

export interface ReportClient {
  id: string;
  name: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  plan: ContentPlan | null;
}
