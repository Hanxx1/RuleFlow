import {version} from '../../package.json';
import {apiBase} from '../core/http';

export const diagnosticServiceOrigin=new URL(apiBase).origin;
export type ConnectionState='idle'|'checking'|'connected'|'failed';
export const connectionLabel:Record<ConnectionState,string>={
  idle:'尚未检查',
  checking:'正在检查',
  connected:'服务连接正常',
  failed:'暂时无法连接服务',
};

export function diagnosticDetails(platform:string,state:ConnectionState,time=new Date()){
  return [
    `有绪 CampusWeave · 前端版本 ${version}`,
    `使用平台：${platform}`,
    `服务地址：${diagnosticServiceOrigin}`,
    `连接结果：${connectionLabel[state]}`,
    `生成时间：${time.toISOString()}`,
  ].join('\n');
}
