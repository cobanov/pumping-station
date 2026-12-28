export type Surface = 'wood' | 'metal' | 'concrete' | 'plastic' | 'rubber' | 'glass';

export interface SurfaceDef {
  friction: number;
  restitution: number;
}

export const SURFACES: Record<Surface, SurfaceDef> = {
  wood: { friction: 0.6, restitution: 0.15 },
  metal: { friction: 0.45, restitution: 0.2 },
  concrete: { friction: 0.75, restitution: 0.05 },
  plastic: { friction: 0.4, restitution: 0.3 },
  rubber: { friction: 0.9, restitution: 0.55 },
  glass: { friction: 0.35, restitution: 0.1 },
};
