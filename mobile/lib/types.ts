export type ListingImage = { url: string; public_id?: string };

export type ListingVideo = { url: string; public_id?: string; thumbnail?: string };

export type ListingLocation = {
  suburb?: string;
  city?: string;
  state?: string;
  address?: string;
};

export type ListingCardItem = {
  _id: string;
  title: string;
  price: number;
  listingType: string;
  propertyType?: string;
  rentPeriod?: string;
  bedrooms?: number;
  bathrooms?: number;
  area?: number;
  isBoosted?: boolean;
  featured?: boolean;
  status?: string;
  location?: ListingLocation;
  images?: ListingImage[];
  videos?: ListingVideo[];
};
