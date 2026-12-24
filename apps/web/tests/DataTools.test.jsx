// @vitest-environment jsdom
import { describe,it,expect,afterEach } from 'vitest';
import { render,screen,cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { DataImports,Reports } from '../src/DataTools.jsx';
afterEach(cleanup);
function mount(component){
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  return render(<QueryClientProvider client={client}>{component}</QueryClientProvider>);
}
describe('data tools',()=>{
  const api={get:async()=>({data:[]})};
  it('requires a file before preview',()=>{
    mount(<DataImports api={api}/>);
    expect(screen.getByRole('button',{name:'Preview import'}).disabled).toBe(true);
    expect(screen.getByLabelText('Record type')).toBeTruthy();
  });
  it('requires a project for site reports',async()=>{
    mount(<Reports api={api}/>);
    await userEvent.selectOptions(screen.getByLabelText('Report type'),'site');
    expect(screen.getByLabelText('Project').required).toBe(true);
  });
});
