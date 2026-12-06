export type GuideWorkItemType = 'EPIC' | 'FEATURE' | 'STORY' | 'TASK' | 'BUG';

export interface WorkItemTypeGuide {
  type: GuideWorkItemType;
  levelLabelTh: string;
  levelLabelEn: string;
  optionLabelTh: string;
  optionLabelEn: string;
  whatTh: string;
  whatEn: string;
  howToUseTh: string;
  howToUseEn: string;
  exampleTh: string;
  exampleEn: string;
  estimateRuleTh: string;
  estimateRuleEn: string;
  badgeClass: string;
  boxClass: string;
}

export const WORK_ITEM_GUIDES: Record<GuideWorkItemType, WorkItemTypeGuide> = {
  EPIC: {
    type: 'EPIC',
    levelLabelTh: 'ระดับ 1 — เป้าหมายใหญ่',
    levelLabelEn: 'Level 1 — Strategic Goal',
    optionLabelTh: 'EPIC — เป้าหมายใหญ่ / โครงการหลัก (ระดับ 1)',
    optionLabelEn: 'EPIC — Strategic Goal (Level 1)',
    whatTh: 'เป้าหมายธุรกิจหรือกลุ่มงานขนาดใหญ่ระดับไตรมาสที่ต้องใช้หลาย Sprint ในการทำให้สำเร็จ',
    whatEn: 'Large multi-sprint business initiative or quarterly strategic objective.',
    howToUseTh:
      'สร้างไว้บนสุดเพื่อคลุมภาพรวม แล้วค่อยแตกเป็น Feature ข้างใต้ (ไม่ต้องลง Sprint และไม่ต้องใส่ชั่วโมง ระบบจะสรุป % ความคืบหน้าจากงานลูกให้อัตโนมัติ)',
    howToUseEn:
      'Place at the top to group Features. No sprint or hour estimate needed — progress rolls up automatically from child tasks.',
    exampleTh: 'ระบบ E-Commerce & ชำระเงินออนไลน์ Phase 1',
    exampleEn: 'E-Commerce & Online Payment Phase 1',
    estimateRuleTh: 'สรุปความคืบหน้า % อัตโนมัติ (Portfolio Rollup)',
    estimateRuleEn: 'Auto-calculated progress rollup',
    badgeClass: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
    boxClass:
      'border-violet-200 bg-violet-50/60 text-violet-950 dark:border-violet-900/60 dark:bg-violet-950/30 dark:text-violet-100',
  },
  FEATURE: {
    type: 'FEATURE',
    levelLabelTh: 'ระดับ 2 — ฟีเจอร์หลัก',
    levelLabelEn: 'Level 2 — Major Capability',
    optionLabelTh: 'FEATURE — ฟีเจอร์ / ความสามารถหลัก (ระดับ 2)',
    optionLabelEn: 'FEATURE — Major Capability (Level 2)',
    whatTh: 'ความสามารถหลักของระบบที่แตกออกมาจาก Epic เพื่อจัดหมวดหมู่ User Story ที่เกี่ยวข้องกัน',
    whatEn: 'Major deliverable capability broken down from an Epic to group related Stories.',
    howToUseTh:
      'ผูกใต้ Epic (ไม่บังคับ) เพื่อจัดระเบียบ Backlog ให้ดูง่าย แล้วแตกเป็น User Story ย่อยๆ ข้างใต้',
    howToUseEn:
      'Link under an Epic (optional) to organize your backlog, then create User Stories underneath.',
    exampleTh: 'ระบบชำระเงินผ่าน QR PromptPay และบัตรเครดิต',
    exampleEn: 'QR PromptPay & Credit Card Checkout',
    estimateRuleTh: 'สรุปความคืบหน้า % จาก Story & Task ลูก',
    estimateRuleEn: 'Rolls up progress from child Stories & Tasks',
    badgeClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    boxClass:
      'border-indigo-200 bg-indigo-50/60 text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-100',
  },
  STORY: {
    type: 'STORY',
    levelLabelTh: 'ระดับ 3 — งานฝั่งผู้ใช้ (ลง Sprint)',
    levelLabelEn: 'Level 3 — User Story (Sprint Scope)',
    optionLabelTh: 'STORY — งานฝั่งผู้ใช้ / User Story (ระดับ 3)',
    optionLabelEn: 'STORY — User Story (Level 3)',
    whatTh: 'ความต้องการหรือคุณค่าที่ส่งมอบให้ผู้ใช้งานได้จบภายใน 1 รอบ Sprint',
    whatEn: 'A user-facing deliverable that can be completed within a single Sprint.',
    howToUseTh:
      'ประเมินขนาดเป็น Story Points (เช่น 3, 5, 8 pts) เพื่อวัดความเร็วทีม (Velocity) จากนั้นดึงเข้า Sprint และกด "แตก Task ย่อย" ให้ทีมลงมือทำ',
    howToUseEn:
      'Estimate with Story Points for Team Velocity, assign to a Sprint, and split into Tasks for daily execution.',
    exampleTh: 'ลูกค้าสามารถสแกน QR เพื่อชำระเงินและรับใบเสร็จอัตโนมัติได้',
    exampleEn: 'Customer can scan QR to pay and receive an instant receipt',
    estimateRuleTh: 'ประเมินด้วย Story Points (ใช้วัดกราฟ Velocity)',
    estimateRuleEn: 'Estimated in Story Points (Team Velocity)',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    boxClass:
      'border-emerald-200 bg-emerald-50/60 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100',
  },
  TASK: {
    type: 'TASK',
    levelLabelTh: 'ระดับ 4 — งานลงมือทำจริง (การ์ดบนบอร์ด)',
    levelLabelEn: 'Level 4 — Execution Task (Kanban Card)',
    optionLabelTh: 'TASK — งานลงมือทำจริง (ระดับ 4 — ต้องผูกใต้ Story)',
    optionLabelEn: 'TASK — Execution Task (Level 4 — Must link to Story)',
    whatTh: 'งานเทคนิคหรือขั้นตอนลงมือทำจริงที่แตกย่อยมาจาก Story (เช่น เขียน API, ทำหน้าจอ, เทสต์)',
    whatEn: 'Concrete engineering, design, or QA execution step split under a Parent Story.',
    howToUseTh:
      'บังคับผูกใต้ Story แม่ (กฎ Must-Link) • ใส่เวลาประเมินเป็นชั่วโมง (ชม.) เพื่อแสดงเป็นการ์ดลากบนบอร์ด 2 มิติ, คำนวณ Capacity รายคน และกราฟ Burndown',
    howToUseEn:
      'Must link to a Parent Story. Estimated in hours for 2D Kanban tracking, member capacity bars, and Sprint Burndown.',
    exampleTh: 'สร้าง API ตรวจสอบสถานะการชำระเงิน QR (4 ชม.)',
    exampleEn: 'Build QR payment verification API (4h)',
    estimateRuleTh: 'ประเมินเป็น ชั่วโมงทำงาน (ชม.) ใช้คิด Capacity & Burndown',
    estimateRuleEn: 'Estimated in Hours (Capacity & Burndown)',
    badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
    boxClass:
      'border-sky-200 bg-sky-50/60 text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-100',
  },
  BUG: {
    type: 'BUG',
    levelLabelTh: 'ข้อผิดพลาด / บั๊กที่ต้องแก้ไข',
    levelLabelEn: 'Defect / Bug to Fix',
    optionLabelTh: 'BUG — ข้อผิดพลาด / บั๊กที่ต้องแก้ไข',
    optionLabelEn: 'BUG — Defect / Bug',
    whatTh: 'ข้อผิดพลาดของระบบที่ต้องซ่อมแซม เลือกโหมดการทำงานได้ 2 แบบตามขนาดของบั๊ก',
    whatEn: 'Software defect that can be tracked at either Task level or Story level.',
    howToUseTh:
      'บั๊กทั่วไปใช้ TASK_LEVEL (ประเมินเป็นชั่วโมง ขึ้นบอร์ดและคิด Capacity ทันที) • บั๊กขนาดใหญ่ใช้ STORY_LEVEL (ประเมิน Story Points และแตก Task ย่อยข้างใต้ได้)',
    howToUseEn:
      'Use TASK_LEVEL for standard fixes (hours & capacity) or STORY_LEVEL for major defects that require child Tasks.',
    exampleTh: 'กดปุ่มชำระเงินซ้ำ 2 ครั้งแล้วระบบสร้างรายการซ้ำ',
    exampleEn: 'Double-clicking Pay creates duplicate transactions',
    estimateRuleTh: 'TASK_LEVEL = ชั่วโมงทำงาน | STORY_LEVEL = Story Points',
    estimateRuleEn: 'TASK_LEVEL = Hours | STORY_LEVEL = Story Points',
    badgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    boxClass:
      'border-rose-200 bg-rose-50/60 text-rose-950 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-100',
  },
};

export const BUG_LEVEL_GUIDES = {
  TASK_LEVEL: {
    labelTh: 'TASK_LEVEL — บั๊กทั่วไป (แนะนำ: นับเป็นชั่วโมง & ขึ้นบอร์ด Kanban)',
    labelEn: 'TASK_LEVEL — Standard Bug (Hours / Capacity / Board Card)',
    descTh:
      'แสดงเป็นการ์ดบนบอร์ด Kanban 2 มิติ และหักชั่วโมงทำงานจาก Capacity ของผู้รับผิดชอบเหมือน Task (ผูกใต้ Story แม่ได้)',
    descEn:
      'Appears as a Kanban card and deducts hours from member sprint capacity like a Task.',
  },
  STORY_LEVEL: {
    labelTh: 'STORY_LEVEL — บั๊กขนาดใหญ่ (นับ Story Points & แตก Task ย่อยได้)',
    labelEn: 'STORY_LEVEL — Major Bug (Story Points & Splittable into Tasks)',
    descTh:
      'ทำงานเหมือน User Story สามารถประเมินเป็น Story Points และกดแตก Task ย่อยให้หลายคนช่วยกันแก้ได้',
    descEn:
      'Behaves like a User Story with Story Points and supports splitting into child Tasks.',
  },
} as const;
