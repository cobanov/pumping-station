import type { RoomData } from '../shared/room.ts';
import { LIGHTING_ROOM } from './lightingRoom.ts';
import { STATION } from './station.ts';
import { YARD } from './yard.ts';

export const ROOMS: Record<string, RoomData> = { station: STATION, yard: YARD, lighting: LIGHTING_ROOM };
