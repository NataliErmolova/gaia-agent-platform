// Cities, pickup branches and delivery options for checkout.
// Branch NAMES are real (the stock_branches lists of the scraped catalog); ids, addresses, phone,
// coordinates and working hours are assumptions (README "Assumptions").

export interface City { cityId: number; cityName: string }
export const CITIES: City[] = [
  { cityId: 1, cityName: "თბილისი" },
  { cityId: 2, cityName: "ბათუმი" },
  { cityId: 3, cityName: "ქუთაისი" },
  { cityId: 4, cityName: "რუსთავი" },
  { cityId: 5, cityName: "ზუგდიდი" },
  { cityId: 6, cityName: "გორი" },
  { cityId: 7, cityName: "ახალციხე" },
  { cityId: 8, cityName: "თელავი" },
];

const B: [string, string][] = [
  ["ზუმერის წერეთლის ფილიალი", "თბილისი"],
  ["ზუმერის პეკინის ფილიალი", "თბილისი"],
  ['ზუმერის "თბილისი ცენტრალის" ფილიალი', "თბილისი"],
  ["ზუმერის City Mall საბურთალო-ს ფილიალი", "თბილისი"],
  ["ზუმერის თბილისი მოლის ფილიალი", "თბილისი"],
  ["ზუმერის City Mall გლდანი-ს ფილიალი", "თბილისი"],
  ['ზუმერის "გლდანი მოლის" ფილიალი', "თბილისი"],
  ["ზუმერის ისთ ფოინთის ფილიალი", "თბილისი"],
  ["ზუმერი რუსთავი მოლის ფილიალი", "რუსთავი"],
  ["ბათუმი ჭავჭავაძის ფილიალი", "ბათუმი"],
  ['ბათუმის "Black Sea Mall"-ის ფილიალი', "ბათუმი"],
  ["ბათუმის გრანდ მოლის ფილიალი", "ბათუმი"],
  ["ქუთაისის ფილიალი", "ქუთაისი"],
  ["ქუთაისი ვესთ მოლი", "ქუთაისი"],
  ["ზუგდიდი მოლის ფილიალი", "ზუგდიდი"],
  ["გორი მოლის ფილიალი", "გორი"],
  ["ახალციხის ფილიალი", "ახალციხე"],
  ["თელავი მოლის ფილიალი", "თელავი"],
];

const DAYS = ["ორშაბათი", "სამშაბათი", "ოთხშაბათი", "ხუთშაბათი", "პარასკევი", "შაბათი", "კვირა"];

export const BRANCHES = B.map(([name, city], i) => ({
  id: i + 1,
  name,
  address: null as string | null,
  phone: "*7007",
  workingHours: DAYS.map((day, d) => ({ id: d + 1, day, from: "10:00", to: d === 6 ? "20:00" : "22:00", working: true })),
  city,
  isOpen: true,
  latitude: null as number | null,
  longitude: null as number | null,
  workingHoursMonToSat: "10:00 - 22:00",
  workingHoursSun: "10:00 - 20:00",
}));

export const branchById = (id: number) => BRANCHES.find((b) => b.id === id);
