type GoogleTime = { hours?: number; minutes?: number };
type GoogleDate = { year: number; month: number; day: number };

export type GoogleListing = {
  name: string;
  title: string;
  storeCode?: string;
  storefrontAddress?: { addressLines?: string[]; locality?: string };
  regularHours?: {
    periods?: { openDay: string; openTime: GoogleTime; closeDay: string; closeTime: GoogleTime }[];
  };
  specialHours?: {
    specialHourPeriods?: {
      startDate: GoogleDate;
      endDate?: GoogleDate;
      closed?: boolean;
      openTime?: GoogleTime;
      closeTime?: GoogleTime;
    }[];
  };
};
