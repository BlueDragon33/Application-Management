export function createLegacyTimePacket(storage: Pick<Storage, "getItem">, prefix: string): Readonly<{
  kind: "RUSSIAN_TIME_TRAINER_HISTORY_V1";
  sourceContract: string;
  lessonId: string | null;
  attempted: readonly string[];
  solved: readonly string[];
  memory: readonly unknown[];
  calendarHistory?: Readonly<{ completedDays: readonly number[]; formId: string | null; settings: Readonly<{rate: number; repeats: number | "continuous"; pause: number}> | null }>;
}>;
