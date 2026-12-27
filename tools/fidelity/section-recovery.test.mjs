import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const src=readFileSync(new URL('../../components/ui/PortfolioSectionBoundary.tsx',import.meta.url),'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function setup(chapter) {
 let reload=0; const replaced=[]; const original={authored:true};
 const exports={}; const el=(type,props)=>({type,props}); const app={location:{href:'https://example.invalid/?from=resume#about',reload:()=>reload++},history:{state:{existing:true},replaceState:(...args)=>replaced.push(args)}};
 vm.runInNewContext(compiled,{exports,URL,window:app,require:n=>n==='react'?{Component:class {constructor(props){this.props=props}}}:{jsx:el,jsxs:el}});
 const Class=exports.PortfolioSectionBoundary;const view=new Class({chapter,children:original});return {view,Class,original,replaced,reloadCount:()=>reload}
}
test('healthy chapter returns original child without inserting a DOM wrapper',()=>{const t=setup('projects');assert.equal(t.view.render(),t.original);});
for(const [chapter,destination] of Object.entries({about:'/Arnav_Resume.pdf',experience:'/Arnav_Resume.pdf',projects:'https://github.com/Arnavpratap2004',contact:'mailto:arnavpratap2003@gmail.com'}))
 test(chapter+' has honest recovery, verified alternate access and no forced reload',()=>{const t=setup(chapter);t.view.state=t.Class.getDerivedStateFromError();let e=t.view.render();const [heading,p,actions]=e.props.children.props.children;const [button,link]=actions.props.children;assert.equal(e.props['aria-labelledby'],heading.props.id);assert.match(p.props.children,/couldn’t load/);assert.equal(link.props.href,destination);assert.equal(t.reloadCount(),0);button.props.onClick();assert.equal(t.reloadCount(),1);let url=t.replaced[0][2];assert.equal(url.hash,'#'+chapter);assert.equal(url.search,'?from=resume')});
