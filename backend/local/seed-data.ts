import type { CollectionPoint, Counts, Item, Shelter } from '../src/domain.ts';

/** Sample data. Every shelter, donor and volunteer here is fictional. */
export const points: CollectionPoint[] = [
  { id: 'karol-bagh-school', name: 'Karol Bagh school hall', area: 'Karol Bagh' },
  { id: 'lajpat-library', name: 'Lajpat Nagar library', area: 'Lajpat Nagar' },
  { id: 'rohini-community', name: 'Rohini community centre', area: 'Rohini' },
];

const c = (blankets: number, jackets: number, sweaters: number, socks: number): Counts => ({ blankets, jackets, sweaters, socks });
type SeedShelter = Pick<Shelter, 'id' | 'name' | 'area' | 'beds' | 'urgency' | 'needs'>;
export const shelters: SeedShelter[] = [
  { id: 'yamuna-night-shelter', name: 'Yamuna night shelter', area: 'Kashmere Gate', beds: 140, urgency: 'critical', needs: c(120, 60, 40, 150) },
  { id: 'asha-family-home', name: 'Asha family home', area: 'Nizamuddin', beds: 64, urgency: 'high', needs: c(50, 45, 60, 80) },
  { id: 'station-road-shelter', name: 'Station Road shelter', area: 'Anand Vihar', beds: 90, urgency: 'high', needs: c(70, 30, 20, 60) },
  { id: 'saket-womens-shelter', name: "Saket women's shelter", area: 'Saket', beds: 38, urgency: 'normal', needs: c(25, 20, 30, 40) },
];

interface SeedPickup { item: Item; quantity: number; donor: string; pointId: string; shelterId: string; then?: 'claimed' | 'delivered'; by?: string }
export const pickups: SeedPickup[] = [
  { item: 'blankets', quantity: 40, donor: 'Gupta Textiles', pointId: 'karol-bagh-school', shelterId: 'yamuna-night-shelter', then: 'delivered', by: 'meera' },
  { item: 'sweaters', quantity: 18, donor: 'Block C residents', pointId: 'lajpat-library', shelterId: 'asha-family-home', then: 'delivered', by: 'arjun' },
  { item: 'socks', quantity: 60, donor: 'Hostel 4 students', pointId: 'rohini-community', shelterId: 'yamuna-night-shelter', then: 'claimed', by: 'farhan' },
  { item: 'jackets', quantity: 15, donor: 'Trail Club', pointId: 'lajpat-library', shelterId: 'station-road-shelter', then: 'claimed', by: 'meera' },
  { item: 'blankets', quantity: 30, donor: 'Sharma family', pointId: 'karol-bagh-school', shelterId: 'yamuna-night-shelter' },
  { item: 'jackets', quantity: 22, donor: 'Noor Garments', pointId: 'rohini-community', shelterId: 'yamuna-night-shelter' },
  { item: 'blankets', quantity: 24, donor: 'Sector 9 RWA', pointId: 'rohini-community', shelterId: 'asha-family-home' },
  { item: 'sweaters', quantity: 16, donor: 'Knitting circle', pointId: 'lajpat-library', shelterId: 'saket-womens-shelter' },
  { item: 'socks', quantity: 35, donor: 'Class 12B', pointId: 'karol-bagh-school', shelterId: 'station-road-shelter' },
];
export const volunteers: Record<string, { id: string; name: string }> = {
  meera: { id: 'meera-nair', name: 'Meera Nair' },
  arjun: { id: 'arjun-rao', name: 'Arjun Rao' },
  farhan: { id: 'farhan-ali', name: 'Farhan Ali' },
};
