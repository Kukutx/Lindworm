/** The models this build comes with, for the view and for the gateway, each fetched only when it is asked for. */
export const MODELS: Record<string, () => Promise<{ default: unknown }>> = {
  factory: () => import('./models/factory.json'),
  microgrid: () => import('./models/microgrid.json'),
  hospital: () => import('./models/hospital.json'),
  city: () => import('./models/city.json'),
  home: () => import('./models/home.json'),
}
