// OpenAKP v0.1 — TypeScript types for the protocol's documents.
// These mirror the JSON Schemas under /schemas. They are intentionally
// permissive (optional-heavy) so partial/generated objects type-check.

export type ObjectType = "knowledge" | "skill" | "workflow" | "capability";
export type AkidType =
  | ObjectType
  | "organization"
  | "agent"
  | "dataset"
  | "model"
  | "relationship";

export type RelationshipType =
  | "uses" | "depends_on" | "requires" | "replaces" | "competes_with"
  | "improves" | "extends" | "references" | "built_with" | "inspired_by"
  | "validated_by" | "generated_by" | "maintained_by";

export interface Scores {
  confidence?: number;
  freshness?: number;
  verification?: number;
  community?: number;
  reputation?: number;
  executionSuccess?: number;
}

export interface Publisher {
  domain: string;
  name?: string;
  akid?: string;
  url?: string;
}

export interface Reference {
  title?: string;
  url?: string;
  akid?: string;
}

export interface Relationship {
  type: RelationshipType;
  to: string;
  from?: string;
  weight?: number;
  evidence?: Reference;
}

export interface Provenance {
  method?: "authored" | "generated" | "imported" | "derived";
  generator?: string;
  sources?: Reference[];
  generatedAt?: string;
}

/** Fields common to every object (see schemas/common.schema.json#/$defs/envelope). */
export interface Envelope {
  akp: string;
  id: string;
  type: ObjectType;
  name: string;
  version: string;
  publisher: Publisher;
  slug?: string;
  summary?: string;
  description?: string;
  authors?: Array<{ name: string; kind?: string; url?: string; akid?: string }>;
  license?: string;
  lang?: string;
  created?: string;
  updated?: string;
  tags?: string[];
  scores?: Scores;
  relationships?: Relationship[];
  provenance?: Provenance;
  digest?: string;
  extensions?: Record<string, unknown>;
}

export interface KnowledgeObject extends Envelope {
  type: "knowledge";
  kind?: string;
  content: { format?: string; body?: string; uri?: string; wordCount?: number };
  topics?: string[];
  references?: Reference[];
}

export interface SkillObject extends Envelope {
  type: "skill";
  goal: string;
  steps: Array<{ id?: string; title?: string; action: string; run?: string; expect?: string; onFailure?: string; optional?: boolean }>;
  requirements?: string[];
  validation?: Array<{ check: string; run?: string; expect?: string }>;
  riskLevel?: "none" | "low" | "medium" | "high" | "critical";
}

export interface WorkflowObject extends Envelope {
  type: "workflow";
  goal: string;
  stages: Array<{ id: string; name: string; skill?: string; dependsOn?: string[] }>;
}

export interface CapabilityObject extends Envelope {
  type: "capability";
  provider: { name: string; kind?: string; url?: string; repository?: string };
  interface: string;
  operations?: Array<Record<string, unknown>>;
}

export type AkpObject =
  | KnowledgeObject | SkillObject | WorkflowObject | CapabilityObject;

export interface Manifest {
  akp: string;
  publisher: Publisher;
  updated: string;
  namespace?: string;
  description?: string;
  counts?: Record<string, number>;
  catalog?: string;
  feeds?: Record<string, string>;
  endpoints?: { object?: string; search?: string; graph?: string };
  registries?: string[];
  verification?: { endpoint?: string; network?: string };
  signing?: { algorithm?: string; publicKey?: string; keyUri?: string };
  policy?: Record<string, unknown>;
}

export interface ObjectSummary {
  id: string;
  type: ObjectType;
  name: string;
  summary?: string | null;
  version: string;
  publisher?: string | null;
  tags?: string[];
  scores?: Scores;
  digest?: string;
}
