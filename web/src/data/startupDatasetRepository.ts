import { DatasetSchema, type Dataset } from "@/domain/schema";
import { ZodError } from "zod";

export class DatasetValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatasetValidationError";
  }
}

export class StartupDatasetRepository {
  constructor(private readonly payload: unknown) {}

  load(): Dataset {
    const parsed = DatasetSchema.safeParse(this.payload);
    if (!parsed.success) {
      throw new DatasetValidationError(formatZod(parsed.error));
    }
    return parsed.data;
  }
}

function formatZod(error: ZodError): string {
  return error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
    .join("\n");
}
