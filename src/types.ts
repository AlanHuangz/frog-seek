export interface FrogSound {
  url: string;
  type: string;
  attribution: string;
  place: string;
  offline?: boolean;
}

export type CallCategory = 'knock' | 'bird' | 'buzz' | 'bark' | 'deep';
export type HabitatCategory = 'home' | 'pond' | 'stream' | 'grass' | 'tree';
export type ColorCategory = 'green' | 'brown' | 'yellow' | 'gray';
export type SizeCategory = 'tiny' | 'small' | 'medium' | 'large';

export interface FrogSpecies {
  id: string;
  taxonId?: number;
  name: string;
  alias?: string;
  scientificName: string;
  family: string;
  statusTag: '本土常見' | '台灣特有種' | '外來種' | '全球蛙種';
  photoUrl: string;
  photoAttribution: string;
  sounds: FrogSound[];
  callOnomatopoeia: string;
  callDescription: string;
  callCategory: CallCategory;
  colorCategories: ColorCategory[];
  sizeCategory: SizeCategory;
  sizeCm: string;
  hasSuctionPads: boolean;
  safetyLevel: 'safe' | 'caution';
  safetyNote: string;
  features: string[];
  habits: string;
  season: string;
  habitatCategories: HabitatCategory[];
  habitatText: string;
  kidTip: string;
}

export interface IdentificationCandidate {
  scientificName: string;
  commonName: string;
  confidence: number;
  reason: string;
  matchedFrog?: FrogSpecies;
}

export interface IdentificationResult {
  mode: 'photo' | 'audio';
  primary: IdentificationCandidate;
  alternatives: IdentificationCandidate[];
  capturedImageUrl?: string;
  recordedAudioUrl?: string;
  acousticSummary?: string;
  timestamp: number;
}

export interface DiscoveryEntry {
  frogId: string;
  firstFoundAt: number;
  count: number;
  via: 'photo' | 'audio' | 'manual';
}

export interface AppSettings {
  geminiApiKey: string;
  autoPlayAfterIdentify: boolean;
}
