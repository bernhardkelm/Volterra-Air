/** An audio output (speaker) as returned by OwnTone's GET /api/outputs. */
export interface OwnToneOutput {
  /** Output ID. OwnTone sends it as a JSON string; the server normalises it to a number. */
  id: number;
  name: string;
  type: string;
  selected: boolean;
  volume: number;
  /** Set by the server: false when previously seen but currently unreachable, true otherwise. */
  available?: boolean;
}
