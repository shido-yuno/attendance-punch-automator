import { test, expect } from '@playwright/test';
import * as Holidays from 'japanese-holidays'; // ライブラリをインポート
import * as dotenv from 'dotenv';
dotenv.config();

// ★ 追加：打刻モードの型定義
type RecordMode = 'both' | 'in' | 'out';
type TargetDay = {
  day: string;
  mode: RecordMode;
};

/*
　ログインページ
*/
test('1ヶ月分の打刻申請を自動化する', async ({ page }) => {
  // 制限時間を5分（300,000ミリ秒）に設定
  test.setTimeout(300000);
  // 1. ログイン処理
  await page.goto(process.env.LOGIN_URL!);
  // ログインID
  await page.fill('#login_id', process.env.LOGIN_ID!);
  // パスワード
  await page.fill('#login_password', process.env.LOGIN_PASSWORD!);
  // 3. サインインボタンをクリック
  await page.locator('#login_button').click();
  // 4. ログイン後の遷移をしっかり待つ
  await page.waitForURL('**/admin/**'); 

  console.log('ログイン成功！');

  /*
  　日付の一覧
  */

  // 1. 「(公休)」という文字を含んでいる行(tr)のうち、一番最初のもの(first)を探す
  const holidayRow = page.locator('tr').filter({ 
    has: page.getByText('(公休)') 
  }).first();

  // 2. その行の中にある「プルダウン（またはボタン）」をクリック
  const selectMenu = holidayRow.locator('.htBlock-selectOther');
  await selectMenu.scrollIntoViewIfNeeded();
  await selectMenu.click();

  // 3. プルダウンが開いたはずなので、キーボードの「下（ArrowDown）」を押す
  await page.keyboard.press('ArrowDown');

  // 4. Enterで確定！
  await page.keyboard.press('Enter');

  /*
    日付の一覧生成（土日祝を除外）
  */
  // ★ 戻り値を文字列の配列から、オブジェクトの配列に変更
  const getBusinessDays = (): TargetDay[] => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth(); // 0:1月, 4:5月...
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const businessDays: TargetDay[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      
      // 1. 土日判定 (0:日, 6:土)
      const dayOfWeek = date.getDay();
      const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);

      // 2. 祝日判定 (ライブラリを使用)
      const isHoliday = Holidays.isHoliday(date);

      if (!isWeekend && !isHoliday) {
        // 自動取得の場合は「出退勤両方(both)」でセット
        businessDays.push({ day: String(d), mode: 'both' });
      }
    }
    return businessDays;
  };

  /*
    日付の決定
  */
  const autoDays = getBusinessDays(); // いつもの全営業日

  // ★ 特定の日だけやりたい時はここにオブジェクト形式で入れる
  // mode には 'both' (両方), 'in' (出勤のみ), 'out' (退勤のみ) を指定
  const manualDays: TargetDay[] = [
    // 【記入例】
    // { day: '14', mode: 'in' },   // 14日は出勤のみ
    // { day: '15', mode: 'out' },  // 15日は退勤のみ
    // { day: '16', mode: 'both' }  // 16日は出退勤両方
  ];

  // manualDays に中身があればそれを使い、なければ自動取得を使う
  const targetDays = manualDays.length > 0 ? manualDays : autoDays;
  
  console.log(`【実行モード】${manualDays.length > 0 ? '手動選択' : '自動全件'} で開始します`);
  console.log(`対象日: ${targetDays.map(t => `${t.day}日(${t.mode})`).join(', ')}`);


  // ★ 行番号を管理する変数（初期状態は1行目からスタート）
  // ※初期状態で4行分入力欄が用意されている前提
  let currentRow = 1;

  for (let i = 0; i < targetDays.length; i++) {
    const { day, mode } = targetDays[i];

    console.log(`--- ${day}日の入力を開始 (モード: ${mode}) ---`);

    // --- ① 出勤の入力 ---
    // modeが 'both' か 'in' の場合のみ実行
    if (mode === 'both' || mode === 'in') {
      
      // 現在の行が5行目以降なら、入力前に「打刻追加」を1回クリックして行を増やす
      if (currentRow > 4) { 
        console.log(`出勤用: ${currentRow}行目用の行を追加するため最下部へスクロール...`);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(500);

        const addButton = page.getByRole('button', { name: '打刻追加' });
        await addButton.scrollIntoViewIfNeeded();
        await addButton.click();
        await page.waitForTimeout(2000); 
      }

      console.log(`出勤打刻を入力 (行: ${currentRow})`);

      // 種別選択　出勤なのでArrowDown1回
      const typeIn = page.locator(`#recording_type_code_${currentRow}`);
      await typeIn.scrollIntoViewIfNeeded();
      await typeIn.click();
      await page.waitForTimeout(500);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');

      // 日付選択
      await page.locator(`#recording_timestamp_date_${currentRow}`).click();
      await page.locator(`a.ui-state-default:not(.ui-priority-secondary)`)
                .filter({ hasText: new RegExp(`^${day}$`) }).click();
      
      // 時刻入力
      const timeIn = page.locator(`#recording_timestamp_time_${currentRow}`);
      await timeIn.waitFor({ state: 'visible' }); 
      await timeIn.scrollIntoViewIfNeeded();
      await timeIn.focus();
      await timeIn.fill('0900');
      await timeIn.press('Tab');

      // 備考入力 (.nth()は0から始まるので -1 する)
      const remarkIn = page.locator('input[name^="request_remark_"]').nth(currentRow - 1);
      await remarkIn.scrollIntoViewIfNeeded();
      await remarkIn.fill('開始打刻忘れ');

      // ★入力を終えたら次の入力のために行番号を+1する
      currentRow++; 
    }

    // --- ② 退勤の入力 ---
    // modeが 'both' か 'out' の場合のみ実行
    if (mode === 'both' || mode === 'out') {
      
      // 現在の行が5行目以降なら、入力前に「打刻追加」を1回クリックして行を増やす
      if (currentRow > 4) { 
        console.log(`退勤用: ${currentRow}行目用の行を追加するため最下部へスクロール...`);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(500);

        const addButton = page.getByRole('button', { name: '打刻追加' });
        await addButton.scrollIntoViewIfNeeded();
        await addButton.click();
        await page.waitForTimeout(2000); 
      }

      console.log(`退勤打刻を入力 (行: ${currentRow})`);

      // 種別選択 退勤なのでArrowDown2回
      const typeOut = page.locator(`#recording_type_code_${currentRow}`);
      await typeOut.scrollIntoViewIfNeeded();
      await typeOut.click();
      await page.waitForTimeout(500);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');

      // 日付選択
      await page.locator(`#recording_timestamp_date_${currentRow}`).click();
      await page.locator(`a.ui-state-default:not(.ui-priority-secondary)`)
                .filter({ hasText: new RegExp(`^${day}$`) }).click();

      // 時刻入力
      const timeOut = page.locator(`#recording_timestamp_time_${currentRow}`);
      await timeOut.waitFor({ state: 'visible' }); 
      await timeOut.scrollIntoViewIfNeeded();
      await timeOut.fill('1700');
      await timeOut.press('Tab');

      // 備考入力 (.nth()は0から始まるので -1 する)
      const remarkOut = page.locator('input[name^="request_remark_"]').nth(currentRow - 1);
      await remarkOut.scrollIntoViewIfNeeded();
      await remarkOut.fill('退勤打刻忘れ');

      // ★入力を終えたら次の入力のために行番号を+1する
      currentRow++; 
    }

    console.log(`${day}日のセット完了！`);
    
    // 1セット終わるたびに少し待機
    await page.waitForTimeout(1000); 

    console.log(`次の準備のため、一旦最下部へスクロールします...`);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(1000); 
  }
   // 入力内容を確認後、手動で登録を実施
  await page.pause();

});