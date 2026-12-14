// API shapes shared by the server and the browser client.
// Timestamps are normalized to ISO 8601 UTC strings by the server.

export type Json = Record<string, unknown>;

export interface StatDefinition {
  name: string;
  description: string;
  default_value: number;
  min_value: number;
  max_value: number;
}

export interface WordList {
  name: string;
  description: string;
  categories: Record<string, string[]>;
}

export interface Features {
  status_effects: boolean;
  time_tracking: boolean;
  factions: boolean;
  currency: boolean;
}

export interface FactionDefinition {
  id: string;
  name: string;
  description: string;
  initial_reputation: number;
}

export interface AdventureSummary {
  id: string;
  title: string;
  description: string;
  stats: StatDefinition[];
  starting_hp: number;
  features: Features;
  currency_name: string;
  session_count: number;
  last_played: string | null;
}

export interface Adventure extends AdventureSummary {
  prompt: string;
  word_lists: WordList[];
  initial_location: string;
  initial_story: string;
  time_config: { starting_hour: number; starting_day: number };
  currency_config: { name: string; starting_amount: number };
  factions: FactionDefinition[];
}

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
  quantity: number;
  properties: Json;
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  status: string;
  objectives: string[];
  completed_objectives: string[];
  rewards: Json;
}

export interface StatusEffect {
  id: string;
  name: string;
  description: string;
  duration: number;
  stat_modifiers: Record<string, number>;
  properties: Json;
  created_at: string | null;
}

export interface PlayerState {
  hp: number;
  max_hp: number;
  score: number;
  location: string;
  stats: Record<string, number>;
  inventory: InventoryItem[];
  quests: Quest[];
  relationships: Record<string, number>;
  custom_data: Json;
  currency: number;
  game_time: number;
  game_day: number;
  updated_at: string | null;
}

export interface SessionListItem {
  id: string;
  adventure_id: string;
  adventure_title: string;
  character_name: string | null;
  location: string;
  hp: number;
  max_hp: number;
  score: number;
  game_day: number;
  game_time: number;
  currency: number | null;
  currency_name: string | null;
  created_at: string | null;
  last_activity: string | null;
  action_count: number;
  quests_active: number;
  quests_done: number;
  last_action: string | null;
}

export interface SessionListResponse {
  sessions: SessionListItem[];
  total: number;
  adventures: { id: string; title: string; count: number }[];
}

export interface SessionDetail {
  id: string;
  adventure: Adventure;
  character_name: string | null;
  created_at: string | null;
  last_activity: string | null;
  state: PlayerState;
  status_effects: StatusEffect[];
  counts: {
    actions: number;
    thoughts: number;
    summaries: number;
    characters: number;
    locations: number;
    items: number;
    factions: number;
  };
}

export interface DiceCheck {
  type: "dice";
  roll: number;
  modifier: number;
  total: number;
  dc: number | null;
  success: boolean | null;
  message: string;
}

export interface SkillCheckResult {
  type: "skill_check";
  stat_value: number;
  threshold: number;
  margin: number;
  success: boolean;
  reason: string | null;
}

export type TimelineEntry =
  | {
      kind: "action";
      id: string;
      at: string | null;
      text: string;
      stat: string | null;
      outcome: string | null;
      score_change: number;
      check: DiceCheck | SkillCheckResult | null;
    }
  | {
      kind: "summary";
      id: string;
      at: string | null;
      summary: string;
      key_events: string[];
      character_changes: string[];
    }
  | {
      kind: "thought";
      id: string;
      at: string | null;
      thought: string;
      story_status: string;
      plan: string;
      user_behavior: string;
    };

export interface TimelineResponse {
  entries: TimelineEntry[];
  hidden_thoughts: number;
}

export interface Memory {
  id: string;
  description: string;
  timestamp: string | null;
  type: string;
  importance: number;
  tags: string[];
  related_entities: string[];
}

export interface Character {
  id: string;
  name: string;
  description: string;
  location: string;
  location_id: string | null;
  stats: Record<string, number>;
  properties: Json;
  memories: Memory[];
  relationship: number | null;
  created_at: string | null;
}

export interface Location {
  id: string;
  name: string;
  description: string;
  connected_to: string[];
  properties: Json;
  created_at: string | null;
}

export interface WorldItem {
  id: string;
  name: string;
  description: string;
  location: string | null;
  location_id: string | null;
  properties: Json;
  created_at: string | null;
}

export interface Faction {
  id: string;
  name: string;
  description: string;
  reputation: number;
  level: string;
  properties: Json;
}

export interface GraphNode {
  id: string;
  name: string;
  known: boolean; // false when referenced but not created via manage_location
  here: boolean;
  npcs: number;
  items: number;
}

export interface World {
  player_location: string;
  player_location_id: string | null;
  locations: Location[];
  characters: Character[];
  items: WorldItem[];
  factions: Faction[];
  relationships: { name: string; value: number; character_id: string | null }[];
  graph: { nodes: GraphNode[]; edges: [string, string][] };
}

export interface Overview {
  sessions: number;
  adventures: number;
  active_sessions: number;
  actions: number;
}

export interface Health {
  status: "ok" | "missing" | "error";
  db_path: string;
  message?: string;
  version: number;
}

export interface LiveEvent {
  version: number;
}
