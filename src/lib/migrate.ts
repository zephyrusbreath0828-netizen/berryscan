/** v1.0.0 → v1.1.0 レコード補完（非破壊） */
import { isAnalysisMode, type AnalysisMode, type AnalysisRecord } from '../types';

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

export function withV110Defaults(row: Partial<AnalysisRecord> & { id: string; createdAt?: string }): AnalysisRecord {
  const mode: AnalysisMode = isAnalysisMode(row.analysisMode) ? row.analysisMode : 'fruit';
  return {
    id: row.id,
    createdAt: str(row.createdAt),
    varietyName: str(row.varietyName, '（品種未設定）'),
    plantId: (row.plantId as string) || null,
    fruitNo: (row.fruitNo as string) || null,
    measurementDate: str(row.measurementDate),
    cultivationGroup: (row.cultivationGroup as string) || null,
    comment: (row.comment as string) || null,
    rMean: num(row.rMean),
    gMean: num(row.gMean),
    bMean: num(row.bMean),
    hMean: num(row.hMean),
    sMean: num(row.sMean),
    vMean: num(row.vMean),
    lValue: num(row.lValue),
    aValue: num(row.aValue),
    bValue: num(row.bValue),
    redIndex: num(row.redIndex),
    redRatio: num(row.redRatio),
    colorVariance: num(row.colorVariance),
    colorScore: num(row.colorScore),
    deviceType: str(row.deviceType, '不明'),
    captureDateTime: str(row.captureDateTime),
    lightingCondition: str(row.lightingCondition, 'その他'),
    analysisMode: mode,
    confidenceScore: num(row.confidenceScore),
    maskArea: num(row.maskArea),
    manualCorrection: row.manualCorrection === true,
    peelRatio: num(row.peelRatio, 15),
    coreRatio: num(row.coreRatio, 10),
  };
}
