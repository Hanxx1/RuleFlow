import {createPinia} from 'pinia';
import {describe,expect,it} from 'vitest';
import {createSSRApp,h,type Component} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {createMemoryHistory,createRouter} from 'vue-router';
import {useAccountStore} from '../stores/account';
import {useDashboardStore} from '../stores/dashboard';
import HomeView from './HomeView.vue';
import MeView from './MeView.vue';
import KnowledgeLibraryView from './KnowledgeLibraryView.vue';
import AccountSettingsView from './AccountSettingsView.vue';
import AuthView from './AuthView.vue';
import HelpView from './HelpView.vue';
import AboutView from './AboutView.vue';
import PrivacyView from './PrivacyView.vue';
import {version} from '../../package.json';
import {displayDeadline,displayScheduledTime} from './homeDates';

async function render(view:Component,path:string,signedIn=false){
  const empty={render:()=>null};
  const routes=['/home','/guide','/imports/new','/forms/import','/courses','/vault','/knowledge','/plan','/cases','/cases/:id',
    '/welcome','/auth/login','/auth/register','/auth/verify','/auth/reset','/imports/:id/forms','/me','/profile','/demo/forms','/settings/account','/settings/devices','/settings/privacy','/help','/about'];
  const router=createRouter({history:createMemoryHistory(),routes:routes.map(path=>({path,component:empty}))});
  const pinia=createPinia();
  await router.push(path);
  if(signedIn){
    const account=useAccountStore(pinia);
    account.user={id:'sample-owner',email:'example@example.invalid'};
    account.settings={display_name:'合成用户'};
    account.completeness={score:0};
    useDashboardStore(pinia).data={
      timezone:'Asia/Shanghai',date:'2026-12-05',total_cases:1,in_progress_cases:1,due_soon_cases:0,completed_cases:0,
      recent_cases:[{id:'sample-case',title:'合成事项',deadline:'2026-12-05T18:00:00Z',relevance:'UNKNOWN'}],
      today_tasks:[{id:'sample-task',title:'合成任务',status:'todo',is_actionable:false,duration_minutes:30,
        materials:[{id:'sample-material',title:'申请表'}]}],
    };
  }
  return renderToString(createSSRApp({render:()=>h(view)}).use(pinia).use(router));
}

describe('public benchmark screens',()=>{
  it('keeps the visitor shortcuts, offline marker and actual routes',async()=>{
    const html=await render(HomeView,'/home');
    for(const path of ['/imports/new','/forms/import?from=home','/courses','/vault','/knowledge','/guide?from=/home','/auth/login']){
      expect(html).toContain('href="'+path+'"');
    }
    expect(html).toContain('离线样例');
    expect(html).toContain('示例事项');
    expect(html).not.toContain('最近事项');
    expect(html).not.toContain('今日任务');
    expect(html).not.toContain('四步快速上手');
    expect(html.match(/class="feature-shortcut feature-shortcut--compact"/g)).toHaveLength(4);
    expect(html).toMatch(/href="\/knowledge"[^>]*>.*?icon_知识库\.svg.*?>知识库</);
    expect(html).toMatch(/href="\/vault"[^>]*>.*?icon_材料库\.svg.*?>材料库</);
  });

  it('keeps real account tasks, status controls and linked materials in the compact layout',async()=>{
    const html=await render(HomeView,'/home',true);
    expect(html).toContain('修改任务状态');
    expect(html).toContain('等待前置步骤');
    expect(html).toContain('申请表');
    expect(html).toContain('href="/cases/sample-case"');
    expect(html).toContain('截止 2026年12月6日 02:00');
    expect(html).toContain('最近事项');
    expect(html.indexOf('合成任务')).toBeLessThan(html.indexOf('修改任务状态'));
    expect(html).not.toContain('访客可体验');
  });

  it('keeps the visitor demo distinct and exposes only the account hub within settings',async()=>{
    const guest=await render(MeView,'/me');
    const signed=await render(MeView,'/me',true);
    for(const html of [guest,signed]){
      expect(html.match(/<section class="settings-group"/g)).toHaveLength(2);
      expect(html).toContain('账户与安全');
      expect(html).toMatch(/href="\/knowledge"[^>]*>.*?icon_知识库\.svg.*?>知识库</);
      expect(html).toMatch(/href="\/vault"[^>]*>.*?icon_材料库\.svg.*?>材料库</);
      expect(html).not.toContain('href="/forms/import');
      expect(html).not.toContain('href="/settings/devices"');
    }
    expect(guest).toMatch(/href="\/demo\/forms"[^>]*>.*?src="\/assets\/icons\/actions\/icon_attach.svg"/);
    expect(guest).not.toContain('退出登录');
    expect(signed).not.toContain('href="/demo/forms"');
    expect(signed).toContain('合成用户');
    expect(signed).toContain('example@example.invalid');
    expect(signed).toContain('>0%<');
  });

  it('distinguishes the knowledge library’s scope and search from the material vault',async()=>{
    const guest=await render(KnowledgeLibraryView,'/knowledge');
    const signed=await render(KnowledgeLibraryView,'/knowledge',true);
    for(const html of [guest,signed]){
      expect(html).toMatch(/<h1[^>]*>知识库<\/h1>/);
      expect(html).toContain('管理和检索校园规则、课程知识资料。');
    }
    expect(signed).toContain('导入资料');
    expect(signed).toContain('检索规则与知识原文');
    expect(signed.indexOf('知识检索')).toBeLessThan(signed.indexOf('已导入资料'));
    expect(signed).toContain('课程范围检索与具体课程筛选尚未接通');
  });

  it('allows privacy access from the guest hub and preserves signed-in security routes',async()=>{
    const guest=await render(AccountSettingsView,'/settings/account');
    const signed=await render(AccountSettingsView,'/settings/account',true);
    expect(guest).toContain('href="/settings/privacy"');
    expect(guest).toContain('href="/auth/login"');
    expect(signed).toContain('href="/settings/devices"');
    expect(signed).toContain('href="/auth/reset?from=account"');
  });

  it('keeps date-only deadlines on the original day and handles invalid dates',()=>{
    expect(displayDeadline('2026-12-05','America/Los_Angeles')).toBe('截止 2026年12月5日');
    expect(displayDeadline('2026-02-31','Asia/Shanghai')).toBe('截止时间待核对');
    expect(displayDeadline(undefined,'Asia/Shanghai')).toBe('截止时间待核对');
    expect(displayDeadline('2026-12-05T16:00:00Z','Asia/Shanghai')).toBe('截止 2026年12月6日 00:00');
    expect(displayScheduledTime('2026-12-05T16:00:00Z','Asia/Shanghai','2026-12-06')).toBe('今日 00:00');
    expect(displayScheduledTime('2026-12-05T15:00:00Z','Asia/Shanghai','2026-12-06')).toBe('2026年12月5日 23:00');
  });
});

describe('authentication presentation',()=>{
  it('preserves the saved notification context across auth links',async()=>{
    const html=await render(AuthView,'/auth/login?formBatch=sample-batch');
    for(const path of ['/imports/sample-batch/forms','/auth/register?formBatch=sample-batch',
      '/auth/verify?formBatch=sample-batch','/auth/reset?formBatch=sample-batch']){
      expect(html).toContain('href="'+path+'"');
    }
    expect(html).toContain('autocomplete="current-password"');
    const details=html.match(/<details[^>]*>/)?.[0];
    expect(details).toContain('class="auth-help"');
    expect(details).not.toMatch(/\bopen(?:\s|=|>)/);
  });

  it('uses masked tokens and a safe back link from account reset',async()=>{
    const verify=await render(AuthView,'/auth/verify');
    expect(verify).toMatch(/id="auth-token"[^>]*type="password"/);
    const reset=await render(AuthView,'/auth/reset?from=account',true);
    expect(reset).toContain('href="/settings/account"');
    expect(reset).toContain('已有重置令牌');
  });

  it('exposes nickname editing without showing hidden preference fields',async()=>{
    const html=await render(AccountSettingsView,'/settings/account',true);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('合成用户');
    expect(html).not.toContain('<select');
    expect(html).not.toContain('语言');
    expect(html).not.toContain('时区');
  });
});

describe('help, about and privacy entry points',()=>{
  it('uses distinct icons for read-only email and password reset',async()=>{
    const html=await render(AccountSettingsView,'/settings/account',true);
    expect(decodeURI(html)).toContain('icon_邮箱.svg');
    expect(html).toContain('icon_重置密码.svg');
  });

  it('displays the bundled version and preserves the about-to-privacy back route',async()=>{
    const about=await render(AboutView,'/about');
    expect(about).toContain('前端版本 '+version);
    expect(about).toContain('href="/settings/privacy?from=about"');
    const fromAbout=await render(PrivacyView,'/settings/privacy?from=about');
    expect(fromAbout).toMatch(/href="\/about"[^>]*aria-label="返回关于有绪"/);
    expect(fromAbout).toContain('离线样例仅用于演示，与账户数据隔离');
    expect(fromAbout).toContain('模型服务');
    expect(fromAbout).toContain('完整课表和本机填表草稿保存在当前设备');
    expect(fromAbout).toContain('同意使用本机课表生成排程预览时');
    expect(fromAbout).toContain('时段及证据标识和课表版本会发送到服务端，并保存在当前账户的排程草稿中');
    expect(fromAbout).toContain('课程名称和原文件不会随该请求发送。');
    const fromSettings=await render(PrivacyView,'/settings/privacy',true);
    expect(fromSettings).toMatch(/href="\/settings\/account"[^>]*aria-label="返回账户与安全"/);
  });

  it('starts with closed FAQs and exposes contextual links and shared diagnostics',async()=>{
    const html=await render(HelpView,'/help');
    const disclosures=html.match(/<details[^>]*>/g)??[];
    expect(disclosures).toHaveLength(5);
    expect(disclosures.every(tag=>!/(?:^|\s)open(?:\s|=|>)/.test(tag))).toBe(true);
    expect(html).toContain('href="/guide?topic=import&amp;from=/help"');
    expect(html).toContain('复制诊断信息');
  });
});
