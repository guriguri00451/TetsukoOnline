/**
 * カメラの許可が「許可」に変わったら handler を呼ぶ。
 * 拒否のあとアドレスバーの鍵アイコンから許可に変えても、ページ側は気づけず止まったままに見えるため。
 * Permissions API が無い・'camera' を問い合わせられない（Firefox など）ブラウザでは監視しない（「もう一度」ボタンで足りる）
 */
export async function onCameraPermissionGranted(
  permissions: Permissions | undefined,
  handler: () => void,
): Promise<void> {
  if (permissions === undefined) return;
  let status: PermissionStatus;
  try {
    status = await permissions.query({ name: 'camera' as PermissionName });
  } catch (error) {
    console.info('カメラの許可の変化を監視できないブラウザです', error);
    return;
  }
  status.addEventListener('change', () => {
    if (status.state === 'granted') handler();
  });
}
