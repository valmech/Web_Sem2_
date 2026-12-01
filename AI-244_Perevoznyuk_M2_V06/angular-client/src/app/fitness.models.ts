export type Category = { id: string; name: string };

export type FitnessDetails = {
  startsAt: string;
  durationMinutes: number;
};

export type Resource = {
  id: string;
  categoryId: string;
  title: string;
  description: string;
  priceMinor: number;
  available: number;
  isActive: boolean;
  version: number;
  tags: string[];
  details: FitnessDetails;
};

export type Booking = {
  id: string;
  resourceId: string;
  quantity: number;
  status: 'Active' | 'Cancelled';
  unitPriceMinor: number;
  totalMinor: number;
  customerCode: string;
  createdAt: string;
};

export type FitnessMeta = {
  variant: number;
  title: string;
  labels: { category: string; resource: string; request: string };
  unit: string;
  fields: Array<{ name: string; type: string; description: string; min?: number; max?: number }>;
  dateField: string | null;
  seedBaseDate: string;
  timeZone: string;
};

export type Summary = {
  resourceCount: number;
  activeResourceCount: number;
  availableUnits: number;
  activeRequestCount: number;
  cancelledRequestCount: number;
  reservedUnits: number;
  activeAmountMinor: number;
};

export type ResourceList = { items: Resource[]; total: number; page: number; pageSize: number };
export type BookingList = { items: Booking[]; total: number; page: number; pageSize: number };

export type ResourceFilters = {
  categoryId?: string;
  date?: string;
  minAvailable?: number;
  q?: string;
  minPriceMinor?: number;
  maxPriceMinor?: number;
  field?: string;
  value?: string;
  sort?: 'title' | 'priceAsc' | 'priceDesc' | 'dateAsc';
  page?: number;
  pageSize?: number;
  fail?: boolean;
  delayMs?: number;
};

export type ResourceInput = {
  categoryId: string;
  title: string;
  description: string;
  priceMinor: number;
  available: number;
  details: FitnessDetails;
  tags: string[];
};
