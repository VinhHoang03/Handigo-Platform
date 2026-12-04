from pathlib import Path
from io import BytesIO
from PIL import Image, ImageDraw, ImageOps
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR

folder=Path('note/outputs/handigo-bao-ve')
W,H=13.333333,7.5
WHITE='FFFFFF'; PAPER='FBFAF7'; INK='233C36'; GREEN='1D6A5C'; DARK='173B35'; MID='2D8272'; PALE='EAF3EE'; LINE='C8D9D2'; MUTE='435B55'; GOLD='8D491E'
r=Presentation()
r.slide_width=Inches(W); r.slide_height=Inches(H)
r.core_properties.title='Building Handigo – An platform that connects customers with home service providers'
r.core_properties.author='Team SE_39'
r.core_properties.subject='A platform for booking home services'
src1='https://docs.google.com/document/d/1z1HjWrg21f1_Pm4DRoVYMfIFQVjaXk86FWRJ_87T-Nk/edit'
src2='https://docs.google.com/document/d/1VnMkjpggjZbNVbEGc5jD-6zb7BPXbHePVscZJ76sRKI/edit'
src3='https://docs.google.com/document/d/1gixAuBGli0ILNPT5Uc24owIyaSmVa0zxfCze5SiD3nw/edit'
src4='https://docs.google.com/document/d/1KM0HRM1ME8iGXGaMOhVaCvRkLhDisIvkNXse9FbAIEU/edit'
src5='https://docs.google.com/spreadsheets/d/1JZAO0jt-98L62Wfwh12sD1zxF5LYKPMGSeaujWGo-F4/edit#gid=2069596553'
srcu='https://docs.google.com/spreadsheets/d/1I4gXP-WjrmksnCzzzy6PuOck-SWInrJZT6INRso_bO0/edit#gid=831271781'
src6='https://docs.google.com/document/d/1bJQ44KHhhQpW8xLeYe6LXUL0UAmhSMpgef8dWW1GGek/edit'
def rgb(v): return RGBColor.from_string(v)
def inch(v): return Inches(v)
def style(sh,fill,stroke=None):
 sh.fill.solid(); sh.fill.fore_color.rgb=rgb(fill)
 if stroke: sh.line.color.rgb=rgb(stroke); sh.line.width=Pt(.85)
 else: sh.line.fill.background()
 return sh
def box(s,x,y,w,h,fill=WHITE,stroke=None,kind=MSO_SHAPE.RECTANGLE):
 return style(s.shapes.add_shape(kind,inch(x),inch(y),inch(w),inch(h)),fill,stroke)
def poly(s,pts,fill):
 b=s.shapes.build_freeform(inch(pts[0][0]),inch(pts[0][1]))
 b.add_line_segments([(inch(x),inch(y)) for x,y in pts[1:]])
 return style(b.convert_to_shape(),fill)
def line(s,x,y,u,v,color=LINE):
 q=s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT,inch(x),inch(y),inch(u),inch(v))
 q.line.color.rgb=rgb(color); q.line.width=Pt(1)
def txt(s,value,x,y,w,h,size=20,color=INK,bold=False,serif=False,align=PP_ALIGN.LEFT):
 sh=s.shapes.add_textbox(inch(x),inch(y),inch(w),inch(h))
 tf=sh.text_frame; tf.word_wrap=True
 tf.margin_left=tf.margin_right=Pt(0); tf.margin_top=tf.margin_bottom=Pt(0)
 tf.vertical_anchor=MSO_ANCHOR.MIDDLE
 for i,val in enumerate(value.split('\n')):
  p=tf.paragraphs[0] if i==0 else tf.add_paragraph()
  p.alignment=align; p.space_after=Pt(0); p.space_before=Pt(0); p.line_spacing=1.06
  run=p.add_run(); run.text=val
  f=run.font; f.name='Times New Roman'; f.size=Pt(size); f.bold=bold; f.color.rgb=rgb(color)
 return sh
def dot(s,x,y,color=LINE):
 for i in range(8):
  for j in range(4):
   box(s,x+i*.085,y+j*.085,.017,.017,color,kind=MSO_SHAPE.OVAL)
def picture(s,name,x,y,w,h,frame=False):
 path=folder/name
 im=Image.open(path).convert('RGBA')
 a=min(w/im.width,h/im.height); xx=x+(w-im.width*a)/2; yy=y+(h-im.height*a)/2
 if frame: box(s,xx-.04,yy-.04,im.width*a+.08,im.height*a+.08,WHITE,LINE)
 s.shapes.add_picture(str(path),inch(xx),inch(yy),width=inch(im.width*a),height=inch(im.height*a))
def panelshot(s,name):
 im=Image.open(folder/name).convert('RGB')
 focus=(.78,.49) if name=='goc-1-0-0.png' else (.5,.48)
 im=ImageOps.fit(im,(960,850),centering=focus)
 if name.startswith('handigo-divider-'):
  inset=ImageOps.contain(im,(775,725)); bg=Image.new('RGB',(960,850),'#EAF3EE'); bg.paste(inset,(173,(850-inset.height)//2)); im=bg
 mask=Image.new('L',im.size); ImageDraw.Draw(mask).polygon([(199,0),(959,0),(959,849),(199,849),(0,424)],fill=255)
 im.putalpha(mask); data=BytesIO(); im.save(data,format='PNG'); data.seek(0)
 poly(s,[(8.71,1.1),(W,1.1),(W,6.38),(8.71,6.38),(7.43,3.74)],WHITE)
 s.shapes.add_picture(data,inch(7.59),inch(1.23),width=inch(W-7.59),height=inch(5.02))
def new(note,source=None):
 s=r.slides.add_slide(r.slide_layouts[6]); s.background.fill.solid(); s.background.fill.fore_color.rgb=rgb(PAPER)
 s.notes_slide.notes_text_frame.text=note+('\n\nSource: '+source if source else '')
 return s
def band(s,title,source=None):
 box(s,0,0,W,.88,GREEN)
 poly(s,[(10.8,0),(W,0),(W,.88),(10.3,.88)],MID)
 for j in range(7): line(s,12.28+j*.13,.86,12.72+j*.094,0,'60A69A')
 dot(s,10.93,.2,'5EA497'); dot(s,.17,6.75)
 txt(s,title,.64,.08,11.2,.68,28,WHITE,True,True)
 poly(s,[(0,7.31),(12.45,7.31),(12.69,7.5),(0,7.5)],GREEN)
 txt(s,'HANDIGO  /  SE_39',.54,7.01,2.2,.20,9,MUTE,True)
 txt(s,f'{len(r.slides):02}',12.15,6.95,.55,.25,11,MUTE,True,align=PP_ALIGN.RIGHT)
 if source: txt(s,source,3.1,7.0,7.5,.22,9,MUTE,align=PP_ALIGN.CENTER)
 return s
def page(title,note,source=None,caption=None): return band(new(note,source),title,caption)
def divider(title,num,desc,im,note,source=None):
 s=new(note,source)
 poly(s,[(8.18,0),(W,0),(W,H),(8.28,H),(9.48,5.34),(7.3,3.75),(9.43,1.74)],DARK)
 poly(s,[(8.18,0),(10.48,0),(8.81,2.6),(7.3,3.75),(9.43,1.74)],MID)
 poly(s,[(7.3,3.75),(9.48,5.34),(10.67,H),(8.28,H),(9.48,5.34)],GREEN)
 panelshot(s,im)
 poly(s,[(0,0),(1.26,0),(.74,.52),(0,.52)],GREEN)
 dot(s,.23,6.82); dot(s,12.42,.24,'6EAA9D'); dot(s,12.45,6.84,'6EAA9D')
 if num:
  txt(s,num,.77,2.3,5.8,.35,13,GREEN,True)
  txt(s,title,.73,2.78,6.55,1.44,39,INK,True,True)
  txt(s,desc,.78,4.46,5.7,1.0,18,MUTE)
 return s
def subtitle(s,headline):
 txt(s,headline,.72,1.14,11.95,.58,20,INK,True,True)
def note_bar(s,value,y=6.28):
 box(s,.72,y,11.88,.48,PALE)
 txt(s,value,.92,y+.03,11.48,.4,12,INK)
def columns(s,items,y=2.02,hs=3.8):
 n=len(items); w=(11.88-(n-1)*.28)/n
 for i,(title,body) in enumerate(items):
  x=.72+i*(w+.28)
  box(s,x,y,w,hs,WHITE,LINE)
  box(s,x,y,w,.075,GREEN)
  txt(s,title,x+.2,y+.24,w-.4,.68,19,GREEN,True,True)
  sh=txt(s,body,x+.2,y+1.03,w-.4,hs-1.12,17,INK)
  sh.text_frame.vertical_anchor=MSO_ANCHOR.TOP
def labels(s,items,x,y,w,step=1.26):
 for i,(head,body) in enumerate(items):
  yy=y+i*step
  box(s,x,yy+.13,.14,.17,MID,kind=MSO_SHAPE.CHEVRON)
  txt(s,head,x+.29,yy,w-.31,.39,16,GREEN,True,True)
  txt(s,body,x+.29,yy+.45,w-.35,step-.46,15,INK)
def flow(s,items,y=3.15,low=False):
 n=len(items); w=(11.88-(n-1)*.36)/n
 for i,item in enumerate(items):
  x=.72+i*(w+.36)
  box(s,x,y,w,.9,PALE,LINE)
  txt(s,item,x+.11,y+.05,w-.22,.8,14,INK,True,align=PP_ALIGN.CENTER)
  if i<n-1: box(s,x+w+.09,y+.32,.18,.20,MID,kind=MSO_SHAPE.CHEVRON)
def table(s,headers,rows,widths,x=.72,y=2.0,rh=.57,fs=15):
 sh=s.shapes.add_table(len(rows)+1,len(headers),inch(x),inch(y),inch(sum(widths)),inch(rh*(len(rows)+1)))
 t=sh.table; t.first_row=False; t.horz_banding=False
 for j,w in enumerate(widths): t.columns[j].width=inch(w)
 for i,row in enumerate([headers]+rows):
  t.rows[i].height=inch(rh)
  for j,v in enumerate(row):
   c=t.cell(i,j); c.fill.solid(); c.fill.fore_color.rgb=rgb(GREEN if i==0 else (WHITE if i%2 else PALE))
   c.margin_left=c.margin_right=inch(.15); c.margin_top=c.margin_bottom=inch(.05); c.vertical_anchor=MSO_ANCHOR.MIDDLE
   p=c.text_frame.paragraphs[0]; p.alignment=PP_ALIGN.LEFT
   run=p.add_run(); run.text=str(v); run.font.name='Times New Roman'; run.font.size=Pt(fs)
   run.font.bold=(i==0 or j==0); run.font.color.rgb=rgb(WHITE if i==0 else INK)
 return t
def two_diagrams(s,items):
 for i,(head,img) in enumerate(items):
  x=.72+i*6.03
  txt(s,head,x,1.07,5.9,.42,17,GREEN,True,True)
  picture(s,img,x,1.63,5.9,5.12)
def single_diagram(s,img,items):
 picture(s,img,.73,1.18,7.55,5.48)
 line(s,8.48,1.43,8.48,6.42)
 labels(s,items,8.76,1.65,3.72,1.52)
def market(name,img,good,limit):
 s=new('Use the comparison from Report 1. Focus on one strength and one gap relevant to Handigo.',src1)
 poly(s,[(7.1,0),(W,0),(W,H),(7.1,H),(6.39,3.75)],GREEN)
 dot(s,.19,.23); dot(s,12.47,.25,'6EAA9D'); dot(s,.19,6.77)
 txt(s,'EXISTING SYSTEMS',.72,.61,5.7,.57,28,INK,True,True)
 labels(s,[('Strength',good),('Gap',limit)],.74,2.02,5.28,1.7)
 picture(s,img,7.38,1.55,5.45,3.6,True)
 txt(s,name,7.38,5.3,5.45,.62,25,WHITE,True,True,PP_ALIGN.CENTER)
 txt(s,'Source: Report 1 · Existing Systems',.72,6.7,5.9,.27,10,MUTE)
 return s
hero='goc-1-0-0.png'
# Bìa, thành viên và mục lục
s=divider('',None,'',hero,'Good morning or afternoon. Team SE_39 is presenting Handigo, a platform that connects customers with home service providers.',src1)
picture(s,'truong.png',.67,.64,2.08,.83)
txt(s,'CAPSTONE PROJECT  /  FACULTY DEFENSE',.74,1.98,6.35,.41,14,GREEN,True)
txt(s,'Building Handigo',.70,2.52,6.55,1.05,47,INK,True,True)
txt(s,'– An platform that connects customers with\nhome service providers',.75,3.74,6.4,.96,23,INK,False,True)
line(s,.76,4.88,5.85,4.88)
txt(s,'Date: December 7, 2026\nPresenter: Handigo Team (SE_39)\nMentor: Nguyễn Thị Hạnh',.76,5.19,6.35,1.21,18,INK)
s=new('Introduce the faculty supervisor and the four team members.',src1)
poly(s,[(0,0),(1.2,0),(.63,.86),(0,.86)],GREEN); poly(s,[(10.15,0),(W,0),(W,.63),(10.48,.63)],DARK)
txt(s,'OUR TEAM',.7,.93,11.9,.88,39,INK,True,True,PP_ALIGN.CENTER)
txt(s,'Team SE_39  ·  Mentor Nguyễn Thị Hạnh',.7,1.91,11.9,.47,17,MUTE,align=PP_ALIGN.CENTER)
for i,(initial,name,code,role) in enumerate([('HV','Nguyễn Thái Hoàng Vinh','DE190009','Team Leader'),('AT','Nguyễn Ngọc Anh Tuấn','DE181037','Team Member'),('DT','Trần Đức Trung','DE181059','Team Member'),('DC','Phạm Đình Chánh','DE181077','Team Member')]):
 x=.66+i*3.05
 box(s,x+.86,2.8,1.22,1.22,PALE,GREEN,MSO_SHAPE.OVAL); txt(s,initial,x+.86,2.82,1.22,1.17,23,GREEN,True,True,PP_ALIGN.CENTER)
 txt(s,name,x,4.31,2.95,.5,15,INK,True,True,PP_ALIGN.CENTER)
 txt(s,code+'\n'+role,x,4.97,2.95,.7,14,MUTE,align=PP_ALIGN.CENTER)
poly(s,[(0,7.28),(12.38,7.28),(12.68,7.5),(0,7.5)],GREEN)
s=new('Introduce the agenda. The software requirements section includes the use case and database diagrams.')
box(s,0,0,W,2.23,GREEN); picture(s,"agenda-hero.jpg",0,0,5.06,2.23)
poly(s,[(4.18,0),(5.24,0),(5.24,2.23)],DARK)
txt(s,'TABLE OF CONTENTS',5.2,.36,7.55,1.4,39,WHITE,True,True)
agenda=['Project Introduction','Project Management','Software Requirements','Software Design','Testing','Demo','Conclusion','Questions and Answers']
for i,item in enumerate(agenda):
 x=.84+(i//4)*6.03; y=2.86+(i%4)*.79
 box(s,x,y+.17,.16,.24,MID,kind=MSO_SHAPE.CHEVRON)
 txt(s,item,x+.33,y,4.82,.56,19,INK,False,True)
 txt(s,f'{i+1:02}',x+5.12,y,.38,.56,13,GREEN,True,align=PP_ALIGN.RIGHT)
 line(s,x,y+.66,x+5.58,y+.66)
poly(s,[(0,7.28),(12.38,7.28),(12.68,7.5),(0,7.5)],GREEN)
# Bối cảnh sản phẩm
divider('PROJECT\nINTRODUCTION','01 / PROJECT INTRODUCTION','From a repair request to service tracking and sign-off.',hero,'Open with an air conditioner that is no longer cooling well. The customer knows the symptoms and when they are available, but may be unsure what to book.',src1)
s=page('BACKGROUND CONTEXT','Describe the challenges documented in Report 1 as qualitative observations.',src1,'Source: Report 1 · Project Introduction')
subtitle(s,'Customers often arrange repairs across several channels')
labels(s,[('Finding the right service','Customers know what is wrong with the appliance, but may be unsure whether it needs cleaning or an inspection.'),('Agreeing on availability and cost','For an unclear fault, customers need to know the inspection fee and when they will receive a quote.'),('Tracking work and resolving issues','Schedules, progress, conversations and photos should stay with the order.')],.76,2.02,6.62,1.31)
picture(s,hero,7.7,2.12,4.8,3.68,True)
s=page('BACKGROUND CONTEXT','Explain how a shared order record helps all three roles.',src1)
subtitle(s,'Each role needs different information from the same order')
columns(s,[('Customer','Check the appointment, estimated price, assigned provider and job status.'),('Service Provider','Accept suitable jobs, review the reported issue and submit completion photos.'),('Administrator','Verify profiles and review order status, messages and evidence when a complaint is filed.')],2.14,3.55)
market('FixME','anh-1-1.jpg','A broad repair and maintenance catalog with appointment booking and job tracking.','The documented flow starts with a service category. Customers who only know the symptoms may be unsure which one to select.')
market('bTaskee','anh-1-2.jpg','Customers choose a time slot and see service options and pricing before confirming.','The documented flow suits standardized tasks. Handigo also supports quotes issued after an on-site inspection.')
s=page('SOLUTION','Explain the fixed-price and inspection-based paths. Distinguish photos of the initial condition from completion evidence.',src1,'Source: Report 1 · Project Scope')
subtitle(s,'Handigo manages the full lifecycle of a service order')
table(s,['Problem','How Handigo addresses it'],[
 ('Unclear which service to book','The assistant clarifies the request, checks the catalog and prepares a preview for the customer to confirm.'),
 ('Fault needs an on-site diagnosis','The customer books an inspection. The provider submits a quote after checking the issue.'),
 ('Hard to coordinate during the job','Both sides can follow status updates, share location and message within the order.'),
 ('A dispute needs evidence','An administrator can review order details and the attached photos.')],[4.33,7.55],y=1.96,rh=.77,fs=15)
# Quản lý dự án
divider('PROJECT\nMANAGEMENT','02 / PROJECT MANAGEMENT','Scrum, sprint milestones and work tracking.','handigo-divider-management-tnr.jpg','Introduce how the team organized and tracked the project.',src2)
s=page('PROJECT MANAGEMENT','The plan sets two weeks per sprint. The team builds an increment from the Sprint Backlog, reviews the outcome and identifies improvements.',src2,'Source: Report 2 · Project Management Plan')
subtitle(s,'Each sprint produces an increment the team can review')
flow(s,['Product Backlog','Sprint Planning','Build and Update','Sprint Review','Retrospective'],2.55)
columns(s,[('Planning','Set a sprint goal and choose the work required to meet it.'),('Tracking','Update work daily and meet as a team each week.'),('Review','Compare the increment with the goal and identify improvements.')],4.04,2.09)
s=page('SPRINT','The December 6 milestone is a planned date. Use the phases to explain the sequence from foundational work to integration.',src2,'Source: Report 2 and the original Handigo deck')
subtitle(s,'Three phases from foundation to integration')
for i,(h,d,b) in enumerate([('Sprint 1–3','Aug 3 – Sep 13','Authentication, accounts, service catalog and design documentation.'),('Sprint 4–6','Sep 14 – Oct 25','Orders, dispatch, location tracking, payments and wallets.'),('Sprint 7–9','Oct 26 – Dec 6','Chat, complaints, integration, testing and acceptance.')]):
 x=.72+i*4.05
 line(s,x,2.43,x+3.78,2.43,MID)
 box(s,x+.12,2.23,.4,.4,GREEN,kind=MSO_SHAPE.OVAL)
 txt(s,h,x,2.97,3.78,.55,24,GREEN,True,True)
 txt(s,d,x,3.68,3.78,.44,16,MUTE,True)
 txt(s,b,x,4.35,3.70,1.14,20,INK)
s=page('TASK AND DEFECT TRACKING','Google Sheets tracks planned work. The test documentation lists Jira for defects and Postman for API testing.',src2,'Source: Report 2 · Report 5 Test Documentation')
subtitle(s,'The team tracks sprint progress and links defects to retests')
columns(s,[('Google Sheets','Track tasks, owners and status by sprint.'),('GitHub','Review changes through pull requests and retain the source history.'),('Test Reports','Link test cases, reported defects and retest results.')],2.14,3.62)
s=page('SOURCE CODE MANAGEMENT','Present the branching convention shown in the project materials.',src2,'Source: Handigo defense deck and Report 2')
subtitle(s,'Changes pass through an integration branch before release')
flow(s,['feat/* branch','Pull request','develop branch','Integration Checks','main branch'],2.53)
labels(s,[('Review before merging','Team members review changes and the affected workflows.'),('Document management','The team keeps report versions in Google Drive for review and acceptance.')],.74,4.02,11.65,1.0)
s=page('SOURCE CODE MANAGEMENT','Name the three deliverables and transition to architecture. Follow the technology stack documented in Report 4.',src4)
subtitle(s,'Repository structure for the web app, mobile app and backend')
columns(s,[('React Web App','Browser-based interface, including the administration screens.'),('Flutter Mobile App','Customers book and track services. Providers manage their assigned orders.'),('Express Backend','APIs, business rules, real-time events and third-party integrations.')],2.13,3.6)
# Đặc tả yêu cầu
divider('SOFTWARE\nREQUIREMENTS','03 / SOFTWARE REQUIREMENTS','System actors, use cases and business data.',hero,'Move from the product scope to the permissions and actions of each actor.',src3)
s=page('SYSTEM ACTORS','Explain that a customer can apply to become a service provider and must be approved by an administrator.',src3,'Source: Report 3 · Software Requirements')
subtitle(s,'Three actors take part in the service lifecycle')
columns(s,[('Customer','Find and book services, track orders, pay, rate the service and submit complaints.'),('Service Provider','Submit a profile, accept work, manage appointments, inspect, quote and upload completion photos.'),('Administrator','Approve profiles, manage the catalog, monitor transactions and handle cases.')],2.11,3.7)
s=page('USE CASE OVERVIEW','Read each row by actor. The following slides show the supporting use case diagrams. The database diagrams follow the use cases.',src3,'Source: Report 3 and Handigo use case diagrams')
subtitle(s,'The service order connects actions across all three roles')
table(s,['Actor','Start','During the Job','Completion and Review'],[
 ('Customer','Choose a service, time and address','Track the order and send messages','Pay, rate or file a complaint'),
 ('Service Provider','Receive and accept a job offer','Update progress and quote if needed','Upload completion photos'),
 ('Administrator','Approve profiles and manage settings','Monitor activity','Review supporting evidence')],[2.5,2.9,3.1,3.38],y=2.15,rh=.82,fs=14)
s=page('USE CASES · ACCOUNTS','Use the two original diagrams to describe authentication and role-based account management.',src3,'Source: Handigo diagrams · Report 3')
two_diagrams(s,[('Authentication','goc-5-2-0.png'),('Account Management','goc-5-3-0.png')])
s=page('USE CASES · CATALOG AND ORDERS','Walk through booking, accepting or declining orders and permitted status transitions.',src3,'Source: Handigo diagrams · Report 3')
two_diagrams(s,[('Services and Categories','goc-6-2-0.png'),('Booking and Order Management','goc-6-3-0.png')])
s=page('USE CASES · PAYMENTS AND COMMUNICATION','Explain that payments and wallets follow order rules. Messages and feedback attach to the relevant user or order.',src3,'Source: Handigo diagrams · Report 3')
two_diagrams(s,[('Payments and Finance','goc-7-3-0.png'),('Feedback and Communication','goc-7-2-0.png')])
s=page('USE CASES · SYSTEM OPERATIONS','Name the main administrator actions, including system settings and notifications.',src3,'Source: Handigo diagrams · Report 3')
single_diagram(s,'goc-7-4-0.png',[('Configuration','Manage content and operational settings.'),('Notifications','View and manage system notifications.'),('Monitoring','View operational data with administrator permissions.')])
for title,items in [
 ('DATABASE DIAGRAM',[('Authentication and Accounts','goc-8-2-0.png'),('Services and Categories','goc-8-3-0.png')]),
 ('DATABASE DIAGRAM',[('Booking and Assignment','goc-9-2-0.png'),('Payments, Wallets and Rewards','goc-9-3-0.png')]),
 ('DATABASE DIAGRAM',[('Real-Time Chat and Feedback','goc-10-2-0.png'),('Complaints and Violations','goc-10-3-0.png')]),
 ('DATABASE DIAGRAM',[('Dashboards and System Management','goc-11-2-0.png'),('AI Collections','goc-11-3-0.png')])]:
 s=page(title,'Explain the two groups of MongoDB collections and their relationships. The diagrams are from the original Handigo defense deck.',src4,'Source: Original Handigo database diagrams')
 two_diagrams(s,items)
# Thiết kế và AI
divider('SOFTWARE\nDESIGN','04 / SOFTWARE DESIGN','Architecture, packages and the AI assistant.','handigo-divider-design-tnr.jpg','Explain how the web and mobile clients share a backend before introducing the AI assistant.',src4)
s=page('SYSTEM ARCHITECTURE','Report 4 describes a three-tier architecture. REST handles business actions and Socket.IO delivers real-time events.',src4,'Source: Handigo architecture diagram · Report 4')
single_diagram(s,'goc-12-2-0.png',[('Presentation Layer','React web and Flutter mobile apps.'),('Application Layer','Express runs business rules. Socket.IO synchronizes events.'),('Data and Integrations','MongoDB Atlas, PayOS, Cloudinary and AI services.')])
s=page('PACKAGE DIAGRAM','The web app groups code by pages and features. The backend separates API entry points, business logic and data access.',src4,'Source: Handigo package diagrams · Report 4')
two_diagrams(s,[('React Web App','goc-13-2-0.png'),('Backend Express','goc-13-3-0.png')])
s=page('PACKAGE DIAGRAM','The mobile app is organized by feature. Presentation and data share domain models, and core supports networking and shared functions.',src4,'Source: Handigo package diagrams · Report 4')
single_diagram(s,'goc-14-1-0.png',[('Presentation','Screens, UI state and interactions.'),('Domain','Business models for each feature.'),('Data and Core','API access, networking and shared utilities.')])
s=page('AI MODELS & APPLICATIONS','Introduce the three AI applications. In the demo, focus on booking and customer confirmation.',src4,'Source: Report 4 and the Handigo demo script')
subtitle(s,'AI helps prepare information for review before submission')
columns(s,[('Service Booking','The assistant clarifies the request and prepares an order preview.'),('Inspection Quotes','Providers can dictate a draft quote, review it and then submit it.'),('Document OCR','Extracts document fields for provider applications. Administrators review the completed application.')],2.05,3.92)
s=page('COLLECT DATA','In the demo, the photo is attached for the provider to review. The assistant retrieves catalog, availability and discount information through the backend.',src4)
subtitle(s,'The assistant combines a customer request with booking data')
columns(s,[('Customer Request','“The air conditioner in my bedroom is not cooling well. I would like it cleaned tomorrow morning.”'),('Data to Check','Service, quantity, availability, saved address, discount and payment method.'),('Output','An editable preview. The provider can view the attached photo within the order.')],2.03,3.8)
s=page('QUERY DATA','Demonstrate changing the appointment from 9 to 10 a.m. and reviewing it before confirming. The backend validates the request and permissions.',src4)
subtitle(s,'Customers can edit the request before creating the order')
flow(s,['Describe the Request','Clarify Details','Look Up Data','Preview and Edit','Confirm'],2.65)
note_bar(s,'After confirmation, the backend checks permissions, booking data and eligibility before saving the order.',4.1)
labels(s,[('Demo Example','Change the time, review the price and payment method, then confirm the order.')],.72,4.92,11.55,1.0)
s=page('ORDER ASSIGNMENT AND TRACKING','A provider can accept or decline a request. The system can continue matching if the offer is declined or expires.',src3,'Source: Report 3 and the Handigo demo script')
subtitle(s,'Handigo sends the new order to an eligible service provider')
flow(s,['Create Order','Check Area and Schedule','Send Offer','Provider Accepts','Track and Message'],2.62)
labels(s,[('After Acceptance','Customers can track status, view the shared location and message the provider.'),('When an Issue Is Reported','Administrators can open the case and review the relevant order records.')],.72,4.21,11.65,1.0)
s=page('PRICING PATHS AND POST-SERVICE REVIEW','Payment steps depend on the service and payment method. The inspection path illustrates how Handigo handles an undiagnosed fault.',src3,'Source: Report 3 and the Handigo demo script')
subtitle(s,'The service type determines when the final price is agreed')
table(s,['Path','Main Workflow'],[('Fixed Price','Review the estimated price → confirm → perform the service → sign off'),('Inspection Required','Book an inspection → examine the issue → send a quote → customer responds'),('Post-Service Review','Keep statuses, messages and photos available for dispute review')],[3.48,8.4],y=2.14,rh=.81,fs=16)
# Kiểm thử
divider('TESTING','05 / TESTING','Scope, process and results documented in Report 5.','handigo-divider-testing-tnr.jpg','Introduce the test sources and identify failed and unclassified cases.',src5)
s=page('TESTING DOCUMENTATION','Report 5 describes test levels, case types and tools. Functional and unit results are reported in separate spreadsheets.','https://docs.google.com/document/d/1A6WUinzv9DJpwEZ1oTb5xDK34IfstR1Mm3oMMpUt5D0/edit','Source: Report 5 · Test Documentation')
subtitle(s,'Testing prioritizes workflows that cross roles and integrations')
columns(s,[('Scope','Authentication, accounts, services, orders, payments, communication, notifications and dashboards.'),('Strategy','Test valid flows, invalid inputs, boundary cases and role permissions.'),('Tools and Test Levels','Postman, Jira and GitHub. Unit, integration, system and acceptance testing.')],2.05,3.83)
s=page('TESTING FLOW','When retesting, prioritize the workflow across all three roles and regressions in affected modules. Present the Round 1 figures from the summary.',src5,'Source: Report 5 · Test Workflow')
subtitle(s,'The team tracks defects from reporting through retesting')
flow(s,['Design Cases','Run Tests','Log Defects','Fix and Review','Retest and Update'],2.59)
labels(s,[('Functional Tests','Compare behavior against requirements and verify each role.'),('Unit Tests','Check functions, business rules and boundary cases.')],.75,4.07,11.6,1.12)
s=page('TESTING MANAGEMENT','Round 1 records 615 functional cases: 494 passed and 121 failed. Unit Test Statistics lists 838 cases: 820 passed and 10 failed. Eight cases in OG-TC65 and QV-TC85 have no recorded status. Both sheets were updated on November 28, 2026.',src5+'\n'+srcu,'Source: Report 5 · Test Statistics and Unit Test Statistics')
subtitle(s,'494 of 615 functional tests passed in Round 1')
table(s,['Metric','Functional Tests','Unit Tests'],[
 ('Reported Cases','615','838'),
 ('Passed','494','820'),
 ('Failed','121','10'),
 ('No Recorded Status','0','8'),
 ('Pass Rate out of All Cases','80.33%','97.85%')],[4.65,3.62,3.61],y=1.88,rh=.61,fs=15)
note_bar(s,'The eight unit cases without a recorded status belong to OG-TC65 and QV-TC85.',5.91)
# Demo và kết luận
s=new('Open the customer web app and the provider mobile app. Use the customer web app to demonstrate an air conditioner cleaning order, then accept and process it in the provider app. Open the prepared administrator case for the final exception review.',src6)
poly(s,[(0,0),(1.32,0),(.72,.77),(0,.77)],GREEN)
poly(s,[(11.9,0),(W,0),(W,1.23)],GREEN)
poly(s,[(11.82,7.5),(W,6.85),(W,7.5)],DARK)
picture(s,'truong.png',.67,.60,1.85,.76)
txt(s,'DEMO',.72,1.76,3.02,.84,47,INK,True,True)
txt(s,'Air conditioner cleaning',.75,2.71,2.88,.7,20,GREEN,True,True)
labels(s,[('Customer','Book and confirm the service.'),('Provider','Accept the job and submit completion photos.'),('Administrator','Review the customer no-show case.')],.73,3.52,3.10,.77)
txt(s,'Date: December 7, 2026\nPresenter: Handigo Team (SE_39)',.75,6.19,3.24,.65,13,MUTE)
box(s,4.12,1.84,5.83,3.83,DARK)
picture(s,'handigo-customer-web.jpg',4.25,1.96,5.57,3.56)
box(s,6.76,5.61,.55,.30,DARK)
box(s,6.27,5.9,1.56,.095,DARK)
box(s,10.28,1.82,2.43,4.14,DARK,kind=MSO_SHAPE.ROUNDED_RECTANGLE)
picture(s,'anh-6-270-masked.jpg',10.40,1.94,2.19,3.9)
txt(s,'CUSTOMER WEB',4.20,6.12,5.73,.41,15,GREEN,True,True,PP_ALIGN.CENTER)
txt(s,'PROVIDER APP',10.24,6.12,2.54,.41,15,GREEN,True,True,PP_ALIGN.CENTER)
txt(s,'Screenshots: Report 6 · Vietnamese interface, personal details masked',4.04,6.83,8.75,.28,10,MUTE,align=PP_ALIGN.CENTER)
divider('CONCLUSION','07 / CONCLUSION','Project outcomes, limitations and next steps.','handigo-divider-conclusion-tnr.jpg','Summarize the outcomes, limitations and next steps before taking questions.')
s=new('Summarize the strengths, limitations and next development stage. The failed case count refers to the functional tests in Round 1.',src1+'\n'+src5)
poly(s,[(0,0),(3.42,0),(3.14,.19),(0,.19)],GREEN)
poly(s,[(12.18,0),(W,0),(W,1.10),(12.85,1.10)],GREEN)
poly(s,[(0,6.28),(.75,6.28),(1.53,7.5),(0,7.5)],GREEN)
poly(s,[(10.45,7.50),(10.77,7.28),(W,7.28),(W,7.5)],GREEN)
dot(s,7.57,.25); dot(s,.18,1.44); dot(s,12.61,5.11)
txt(s,'PROJECT SUMMARY',.58,.34,11.15,.68,38,DARK,True,True)
def summary_group(x,y,w,heading,items,color=GREEN):
 box(s,x,y+.12,.19,.22,color,kind=MSO_SHAPE.CHEVRON)
 txt(s,heading,x+.31,y,w-.31,.47,22,INK,True,True)
 for i,item in enumerate(items):
  yy=y+.57+i*.61
  box(s,x+.34,yy+.14,.045,.045,color,kind=MSO_SHAPE.OVAL)
  txt(s,item,x+.48,yy,w-.50,.52,16,INK)
summary_group(.80,1.47,6.90,'Pros',[
 'AI-assisted booking includes a customer confirmation step.',
 'Customers and providers can follow updates in real time.',
 'Order history and photos support complaint review.'
])
summary_group(.80,4.12,6.05,'Cons',[
 '121 of 615 functional tests failed in Round 1.',
 'AI, maps and payments depend on external services.'
],GOLD)
summary_group(7.30,4.50,5.35,'Next Development Stage',[
 'Fix critical defects and rerun failed cases.',
 'Expand regression testing across all three roles.',
 'Improve recovery when integrations are unavailable.'
])
s=new('Invite the panel to ask questions. Refer to the database diagrams in Software Requirements for detailed data relationships.')
poly(s,[(0,0),(1.32,0),(.72,.77),(0,.77)],GREEN); poly(s,[(11.75,0),(W,0),(W,1.53)],GREEN)
poly(s,[(11.77,7.5),(W,6.18),(W,7.5)],DARK)
picture(s,'truong.png',.67,.72,2.1,.85)
txt(s,'QUESTIONS &\nANSWERS',.76,2.16,6.1,1.64,43,INK,True,True)
txt(s,'Date: December 7, 2026\nPresenter: Handigo Team (SE_39)',.79,4.11,5.95,1.06,17,MUTE)
picture(s,'anh-6-153-masked.jpg',7.0,.97,5.16,5.51,True)
s=new('Thank the panel for their time and feedback on Handigo.')
poly(s,[(0,0),(1.32,0),(.72,.77),(0,.77)],GREEN); poly(s,[(11.75,0),(W,0),(W,1.53)],GREEN)
poly(s,[(11.77,7.5),(W,6.18),(W,7.5)],DARK)
picture(s,'truong.png',.67,.72,2.1,.85)
txt(s,'THANK YOU',.77,2.48,7.0,1.07,51,INK,True,True)
txt(s,'HANDIGO',.79,3.9,5.6,.57,22,GREEN,True,True)
txt(s,'Date: December 7, 2026\nPresenter: Handigo Team (SE_39)',.79,4.73,6.0,1.02,17,MUTE)
picture(s,'anh-6-9.jpg',8.2,1.12,3.64,5.55,True)
assert len(r.slides)==44, len(r.slides)
r.slides[0].notes_slide.notes_text_frame.text += '\nRegistered English title: Building Handigo – An platform that connects customers with home service providers\nRegistration: https://docs.google.com/document/d/1XXbORAthkmPt_GuJldLs2P9YyntRH4Aa034IUZh801A/edit'
for slide in r.slides:
 for paragraph in slide.notes_slide.notes_text_frame.paragraphs:
  for run in paragraph.runs:
   run.font.name='Times New Roman'

r.save(folder/'Handigo_SE39_Faculty_Defense_Template_Aligned.pptx')
