export interface CameraErrorDescription {
  title: string;
  howToFix: string;
}

/** getUserMedia の失敗を、画面に出す文言に分類する。分類は DOMException.name だけで行う */
export function describeCameraError(error: unknown): CameraErrorDescription {
  const name = error instanceof Error ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        title: 'カメラとマイクの使用が許可されていません',
        howToFix:
          'Chrome のアドレスバー左の鍵アイコンからカメラとマイクを「許可」に変えてください。自動で始まります（始まらなければ「もう一度」を押してください）。',
      };
    case 'NotFoundError':
    case 'OverconstrainedError':
      return {
        title: 'カメラまたはマイクが見つかりません',
        howToFix: 'カメラとマイクをつないでから、「もう一度」を押してください。',
      };
    case 'NotReadableError':
      return {
        title: 'カメラまたはマイクを開けません',
        howToFix:
          '他のアプリ（Zoom など）がカメラやマイクを使っているかもしれません。閉じてから「もう一度」を押してください。',
      };
    default: {
      const message = error instanceof Error && error.message ? error.message : String(error);
      return {
        title: 'カメラまたはマイクを開けませんでした',
        howToFix: `原因が分かりませんでした（${message}）。ページを開き直してから、もう一度試してください。`,
      };
    }
  }
}
