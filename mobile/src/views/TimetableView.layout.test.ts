import {createPinia} from 'pinia';
import {createSSRApp} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createMemoryHistory, createRouter} from 'vue-router';
import {expect, it} from 'vitest';
import TimetableView from './TimetableView.vue';

async function renderTimetable(origin?: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {path: '/timetable', component: TimetableView},
      {path: '/:pathMatch(.*)*', component: {render: () => null}},
    ],
  });
  if (origin) await router.push(origin);
  await router.push('/timetable');
  return renderToString(createSSRApp(TimetableView).use(createPinia()).use(router));
}

it.each([
  [undefined, '/plan?tab=schedule', '返回日程'],
  ['/profile', '/profile', '返回个人画像'],
  ['/plan?tab=schedule&case=case-7', '/plan?tab=schedule&amp;case=case-7', '返回日程'],
])('keeps the header return destination for entry from %s', async (origin, href, label) => {
  const html = await renderTimetable(origin);
  const back = html.match(/<a\b[^>]*app-header__back[^>]*>/)?.[0];
  expect(back).toContain(`href="${href}"`);
  expect(back).toContain(`aria-label="${label}"`);
});

it('puts semester settings and confirmed courses before entry actions, and keeps the initial state neutral', async () => {
  const html = await renderTimetable();
  const order = ['学期设置','已确认课程','添加课程','手工录入','导入课表','图片、PDF 和 Word 须确认后上传。','按课表安排任务'];
  let offset = 0;
  for (const label of order) {
    const index = html.indexOf(label, offset);
    expect(index, label).toBeGreaterThanOrEqual(offset);
    offset = index + label.length;
  }
  expect(html).not.toContain('当前设备还没有已确认课程。');
  expect(html).not.toContain('确认保存变更');
});
