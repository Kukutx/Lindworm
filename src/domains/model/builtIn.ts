/** The models this build comes with, for the view and for the gateway, each fetched only when it is asked for. */
export const MODELS: Record<string, () => Promise<{ default: unknown }>> = {
  factory: () => import('./models/factory.json', { with: { type: 'json' } }),
  microgrid: () => import('./models/microgrid.json', { with: { type: 'json' } }),
  hospital: () => import('./models/hospital.json', { with: { type: 'json' } }),
  city: () => import('./models/city.json', { with: { type: 'json' } }),
  bologna: () => import('./models/bologna.json', { with: { type: 'json' } }),
  home: () => import('./models/home.json', { with: { type: 'json' } }),
}
