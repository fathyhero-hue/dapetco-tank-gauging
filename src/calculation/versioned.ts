import type { Reading, reviewPumping } from './pumping'

export interface CalibrationReader {
  volume(tankId: string, revision: string, dipCm: number): Promise<string>
}
export async function reviewVersion(reader: CalibrationReader, calculate: ReturnType<typeof reviewPumping>,
  tankId: string, revision: string, reading: Reading, api: string) {
  const volume = await reader.volume(tankId,revision,reading.dipCm)
  return {...calculate(reading,api,volume),tankId,revision}
}
