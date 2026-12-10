import rawSchemes from "@/data/schemes.json";
import { withTranslations } from "@/lib/data/translations";
import { schemeListSchema, type Scheme } from "@/lib/schemas/scheme";

/**
 * Data access for schemes. Methods are async so a database-backed implementation
 * (Postgres/Prisma, MongoDB, ...) can replace the JSON file without touching callers.
 */
export interface SchemeRepository {
  list(): Promise<readonly Scheme[]>;
  getByIds(ids: readonly string[]): Promise<Scheme[]>;
}

export class JsonSchemeRepository implements SchemeRepository {
  private readonly schemes: readonly Scheme[];

  /** Throws if any record is malformed, so bad data is caught at startup and in tests. */
  constructor(raw: unknown = rawSchemes) {
    this.schemes = schemeListSchema.parse(withTranslations(raw));
  }

  async list(): Promise<readonly Scheme[]> {
    return this.schemes;
  }

  async getByIds(ids: readonly string[]): Promise<Scheme[]> {
    const byId = new Map(this.schemes.map((s) => [s.id, s]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }
}

let instance: SchemeRepository | undefined;

export function getSchemeRepository(): SchemeRepository {
  return (instance ??= new JsonSchemeRepository());
}
