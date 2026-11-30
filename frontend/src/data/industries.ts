// Industry Master List — MV GREENTECH PVT LTD
// These are the standard industry segments for leads and customers.

export const INDUSTRY_MASTER_LIST = [
  'Automotive',
  'Electric Vehicles',
  'Hydrogen',
  'Machine Tools',
  'Building Automation',
  'Textile Machinery',
  'Conveyor Belts',
  'Lifts & Elevators',
  'Telecommunications',
  'Electrical T&D Equipments',
  'Solar',
  'Wind Turbines',
  'Defence',
  'Plastic Machinery',
  'Industrial Automation',
  'Highways & Barriers',
  'Nuclear Power',
  'EV Charging & Infrastructure',
  'Warehousing',
  'Mining & Metal Forming',
  'Furniture',
  'Fire & Safety',
  'Agricultural Machinery',
] as const;

export type IndustryType = (typeof INDUSTRY_MASTER_LIST)[number];
