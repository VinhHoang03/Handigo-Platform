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
r.core_properties.title='Handigo | Bảo vệ đồ án tốt nghiệp cấp khoa'
r.core_properties.author='Nhóm SE_39'
r.core_properties.subject='Nền tảng kết nối dịch vụ tại nhà'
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
  f=run.font; f.name='Georgia' if serif else 'Aptos'; f.size=Pt(size); f.bold=bold; f.color.rgb=rgb(color)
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
 mask=Image.new('L',im.size); ImageDraw.Draw(mask).polygon([(199,0),(959,0),(959,849),(199,849),(0,424)],fill=255)
 im.putalpha(mask); data=BytesIO(); im.save(data,format='PNG'); data.seek(0)
 poly(s,[(8.71,1.1),(W,1.1),(W,6.38),(8.71,6.38),(7.43,3.74)],WHITE)
 s.shapes.add_picture(data,inch(7.59),inch(1.23),width=inch(W-7.59),height=inch(5.02))
def new(note,source=None):
 s=r.slides.add_slide(r.slide_layouts[6]); s.background.fill.solid(); s.background.fill.fore_color.rgb=rgb(PAPER)
 s.notes_slide.notes_text_frame.text=note+('\n\nNguồn: '+source if source else '')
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
  txt(s,body,x+.2,y+1.03,w-.4,hs-1.18,17,INK)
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
   run=p.add_run(); run.text=str(v); run.font.name='Aptos'; run.font.size=Pt(fs)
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
 s=new(f'Trình bày theo khảo sát trong Report 1. Nêu một điểm mạnh và một khoảng trống liên quan trực tiếp tới bài toán của Handigo.',src1)
 poly(s,[(7.1,0),(W,0),(W,H),(7.1,H),(6.39,3.75)],GREEN)
 dot(s,.19,.23); dot(s,12.47,.25,'6EAA9D'); dot(s,.19,6.77)
 txt(s,'HỆ THỐNG HIỆN CÓ',.72,.61,5.7,.57,28,INK,True,True)
 labels(s,[('Điểm mạnh',good),('Khoảng trống',limit)],.74,2.02,5.28,1.7)
 picture(s,img,7.38,1.55,5.45,3.6,True)
 txt(s,name,7.38,5.3,5.45,.62,25,WHITE,True,True,PP_ALIGN.CENTER)
 txt(s,'Nguồn: Report 1 · Khảo sát hệ thống hiện có',.72,6.7,5.9,.27,10,MUTE)
 return s
hero='goc-1-0-0.png'
# Bìa, thành viên và mục lục
s=divider('',None,'',hero,'Kính chào quý thầy cô. Nhóm SE_39 xin trình bày Handigo, nền tảng kết nối khách hàng với nhà cung cấp dịch vụ tại nhà.',src1)
picture(s,'truong.png',.67,.64,2.08,.83)
txt(s,'ĐỒ ÁN TỐT NGHIỆP  /  BẢO VỆ CẤP KHOA',.74,1.98,6.35,.41,14,GREEN,True)
txt(s,'HANDIGO',.70,2.54,6.2,1.0,57,INK,True,True)
txt(s,'Nền tảng kết nối dịch vụ tại nhà',.75,3.73,6.23,.86,24,INK,False,True)
line(s,.76,4.88,5.85,4.88)
txt(s,'Nhóm SE_39  ·  Mã đề tài HDG\nGiảng viên hướng dẫn: Nguyễn Thị Hạnh\nĐại học FPT, Đà Nẵng  ·  Học kỳ Fall 2026',.76,5.18,6.3,1.19,16,MUTE)
s=new('Giới thiệu giảng viên hướng dẫn và bốn thành viên. Mã sinh viên theo bản trình chiếu gốc.',src1)
poly(s,[(0,0),(1.2,0),(.63,.86),(0,.86)],GREEN); poly(s,[(10.15,0),(W,0),(W,.63),(10.48,.63)],DARK)
txt(s,'THÀNH VIÊN NHÓM',.7,.93,11.9,.88,39,INK,True,True,PP_ALIGN.CENTER)
txt(s,'Nhóm SE_39  ·  GVHD Nguyễn Thị Hạnh',.7,1.91,11.9,.47,17,MUTE,align=PP_ALIGN.CENTER)
for i,(initial,name,code,role) in enumerate([('HV','Nguyễn Thái Hoàng Vinh','DE190009','Trưởng nhóm'),('ĐC','Phạm Đình Chánh','DE181077','Thành viên'),('ĐT','Trần Đức Trung','DE181059','Thành viên'),('AT','Nguyễn Ngọc Anh Tuấn','DE181037','Thành viên')]):
 x=.66+i*3.05
 box(s,x+.86,2.8,1.22,1.22,PALE,GREEN,MSO_SHAPE.OVAL); txt(s,initial,x+.86,2.82,1.22,1.17,23,GREEN,True,True,PP_ALIGN.CENTER)
 txt(s,name,x,4.31,2.95,.5,15,INK,True,True,PP_ALIGN.CENTER)
 txt(s,code+'\n'+role,x,4.97,2.95,.7,14,MUTE,align=PP_ALIGN.CENTER)
poly(s,[(0,7.28),(12.38,7.28),(12.68,7.5),(0,7.5)],GREEN)
s=new('Giới thiệu cấu trúc. Các sơ đồ dữ liệu chi tiết có thể mở ở phụ lục khi hội đồng cần đối chiếu.')
box(s,0,0,W,2.23,GREEN); picture(s,hero,0,0,5.85,2.23)
poly(s,[(0,0),(3.88,0),(5.8,2.23),(0,2.23)],DARK)
txt(s,'NỘI DUNG TRÌNH BÀY',5.2,.36,7.55,1.4,39,WHITE,True,True)
agenda=['Bối cảnh sản phẩm','Quản lý dự án','Đặc tả yêu cầu','Thiết kế phần mềm','Kiểm thử','Trình diễn','Kết luận','Hỏi đáp']
for i,item in enumerate(agenda):
 x=.84+(i//4)*6.03; y=2.86+(i%4)*.79
 box(s,x,y+.17,.16,.24,MID,kind=MSO_SHAPE.CHEVRON)
 txt(s,item,x+.33,y,4.82,.56,19,INK,False,True)
 txt(s,f'{i+1:02}',x+5.12,y,.38,.56,13,GREEN,True,align=PP_ALIGN.RIGHT)
 line(s,x,y+.66,x+5.58,y+.66)
poly(s,[(0,7.28),(12.38,7.28),(12.68,7.5),(0,7.5)],GREEN)
# Bối cảnh sản phẩm
divider('BỐI CẢNH\nSẢN PHẨM','01 / BỐI CẢNH SẢN PHẨM','Từ nhu cầu sửa chữa đến theo dõi và nghiệm thu dịch vụ.',hero,'Mở bằng ví dụ máy lạnh làm lạnh yếu. Khách biết triệu chứng và lịch rảnh nhưng có thể chưa biết phải đặt dịch vụ nào.',src1)
s=page('BÀI TOÁN ĐẶT DỊCH VỤ TẠI NHÀ','Mô tả khó khăn theo Report 1. Đây là mô tả định tính của bài toán, không phải số liệu khảo sát thị trường.',src1,'Nguồn: Report 1 · Bối cảnh sản phẩm')
subtitle(s,'Việc đặt thợ thường phải qua nhiều kênh rời rạc')
labels(s,[('Tìm đúng dịch vụ','Khách biết thiết bị gặp vấn đề nhưng có thể chưa biết cần vệ sinh hay khảo sát.'),('Chốt lịch và chi phí','Khi lỗi chưa rõ, khách cần biết khoản khảo sát và thời điểm nhận báo giá.'),('Theo dõi và hậu kiểm','Lịch hẹn, tiến độ, trao đổi và ảnh cần được lưu cùng đơn.')],.76,2.08,7,1.25)
picture(s,hero,7.7,2.12,4.8,3.68,True)
s=page('BÀI TOÁN VẬN HÀNH','Nêu lợi ích của một hồ sơ đơn hàng chung cho ba vai trò.',src1)
subtitle(s,'Mỗi vai trò cần một phần thông tin khác nhau trên cùng đơn')
columns(s,[('Khách hàng','Biết lịch hẹn, chi phí dự kiến, người phụ trách và tiến độ xử lý.'),('Nhà cung cấp','Nhận việc phù hợp, có thông tin hiện trạng và lưu ảnh nghiệm thu.'),('Quản trị viên','Xác minh hồ sơ và đối chiếu trạng thái, trao đổi, bằng chứng khi có khiếu nại.')],2.14,3.55)
market('FixME','anh-1-1.jpg','Danh mục sửa chữa và bảo trì rộng. Khách có thể đặt lịch và theo dõi tiến độ.','Luồng đặt trong tài liệu khảo sát bắt đầu từ danh mục có sẵn. Khách mô tả triệu chứng có thể chưa biết chọn loại dịch vụ.')
market('bTaskee','anh-1-2.jpg','Đặt theo khung giờ, tùy chọn rõ và có thông tin chi phí trước khi xác nhận.','Luồng khảo sát phù hợp với dịch vụ được chuẩn hóa. Handigo tập trung thêm vào báo giá sau khảo sát.')
s=page('GIẢI PHÁP HANDIGO','Nêu rõ hai nhánh giá cố định và khảo sát. Phân biệt ảnh hiện trạng với ảnh nghiệm thu.',src1,'Nguồn: Report 1 · Phạm vi đề tài')
subtitle(s,'Handigo quản lý toàn bộ vòng đời của một đơn dịch vụ')
table(s,['Vấn đề','Cách Handigo xử lý'],[
 ('Khách chưa biết chọn dịch vụ','Trợ lý hỏi bổ sung, tra danh mục và tạo bản xem trước để khách xác nhận.'),
 ('Lỗi chưa đủ thông tin để báo giá','Đặt khảo sát trước. Nhà cung cấp lập báo giá sau khi kiểm tra.'),
 ('Khó phối hợp khi đang làm','Cập nhật trạng thái, chia sẻ vị trí và trao đổi theo đơn.'),
 ('Cần xác minh khi có tranh chấp','Quản trị viên đối chiếu thông tin và ảnh gắn với đơn.')],[4.33,7.55],y=1.96,rh=.77,fs=15)
# Quản lý dự án
divider('QUẢN LÝ\nDỰ ÁN','02 / QUẢN LÝ DỰ ÁN','Kế hoạch Scrum, các sprint và cách theo dõi công việc.','mau-anh-10.jpg','Trình bày quá trình tổ chức dự án theo tài liệu quản lý.',src2)
s=page('PHƯƠNG PHÁP SCRUM','Mỗi sprint kéo dài hai tuần theo kế hoạch. Sau khi lập Sprint Backlog, nhóm triển khai, rà soát kết quả và cải tiến cách làm.',src2,'Nguồn: Report 2 · Project Management Plan')
subtitle(s,'Mỗi sprint tạo một phần sản phẩm có thể rà soát')
flow(s,['Product Backlog','Sprint Planning','Thực hiện và cập nhật','Sprint Review','Retrospective'],2.55)
columns(s,[('Lập kế hoạch','Chọn mục tiêu và việc cần thực hiện trong sprint.'),('Theo dõi','Cập nhật công việc hằng ngày và họp nhóm hằng tuần.'),('Đánh giá','Đối chiếu kết quả với mục tiêu, ghi việc cần cải tiến.')],4.04,2.09)
s=page('KẾ HOẠCH 9 SPRINT','Các mốc đến 06/12 là kế hoạch. Dùng mốc để giải thích thứ tự ưu tiên giữa nền tảng, nghiệp vụ và tích hợp.',src2,'Nguồn: Report 2 và bản slide bảo vệ gốc')
subtitle(s,'Ba giai đoạn phát triển từ nền tảng đến tích hợp')
for i,(h,d,b) in enumerate([('Sprint 1–3','03/08–13/09','Xác thực, tài khoản, danh mục và tài liệu thiết kế.'),('Sprint 4–6','14/09–25/10','Đặt đơn, điều phối, vị trí, thanh toán và ví.'),('Sprint 7–9','26/10–06/12','Chat, khiếu nại, tích hợp, kiểm thử và nghiệm thu.')]):
 x=.72+i*4.05
 line(s,x,2.43,x+3.78,2.43,MID)
 box(s,x+.12,2.23,.4,.4,GREEN,kind=MSO_SHAPE.OVAL)
 txt(s,h,x,2.97,3.78,.55,24,GREEN,True,True)
 txt(s,d,x,3.68,3.78,.44,16,MUTE,True)
 txt(s,b,x,4.35,3.70,1.14,20,INK)
s=page('THEO DÕI CÔNG VIỆC VÀ LỖI','Google Sheets được dùng để theo dõi đầu việc trong kế hoạch. Tài liệu kiểm thử nêu Jira để theo dõi lỗi, Postman để kiểm tra API. Phân biệt quản lý tiến độ với quản lý lỗi.',src2,'Nguồn: Report 2 · Report 5 Test Documentation')
subtitle(s,'Nhóm theo dõi tiến độ và truy vết lỗi qua từng lần sửa')
columns(s,[('Google Sheets','Theo dõi đầu việc, người phụ trách và trạng thái theo sprint.'),('GitHub','Duyệt thay đổi qua pull request và lưu lịch sử mã nguồn.'),('Báo cáo kiểm thử','Liên kết ca kiểm thử, lỗi được ghi nhận và kết quả chạy lại.')],2.14,3.62)
s=page('QUẢN LÝ MÃ NGUỒN','Mô tả quy ước nhánh theo bản báo cáo cũ. Không coi sơ đồ quy ước là bằng chứng trạng thái hiện tại của từng nhánh.',src2,'Nguồn: Bản slide bảo vệ Handigo và Report 2')
subtitle(s,'Thay đổi đi qua nhánh tích hợp trước khi vào bản ổn định')
flow(s,['Nhánh feat/*','Pull request','Nhánh develop','Kiểm tra tích hợp','Nhánh main'],2.53)
labels(s,[('Rà soát trước khi hợp nhất','Thành viên đối chiếu phần thay đổi và các luồng nghiệp vụ liên quan.'),('Quản lý tài liệu','Nhóm lưu báo cáo theo phiên bản trên Google Drive để đối chiếu khi nghiệm thu.')],.74,4.02,11.65,1.0)
s=page('CÁC THÀNH PHẦN BÀN GIAO','Dùng slide để định vị các thành phần trong bộ báo cáo và khi chuyển sang kiến trúc. Nêu công nghệ theo Report 4.',src4)
subtitle(s,'Web, ứng dụng di động và máy chủ dùng chung nghiệp vụ')
columns(s,[('Web React','Giao diện trên trình duyệt, gồm các màn hình quản trị.'),('Ứng dụng Flutter','Giao diện đặt và theo dõi dịch vụ của khách hàng, xử lý đơn của nhà cung cấp.'),('Máy chủ Express','API, nghiệp vụ, giao tiếp thời gian thực và tích hợp bên ngoài.')],2.13,3.6)
# Đặc tả yêu cầu
divider('ĐẶC TẢ\nYÊU CẦU','03 / ĐẶC TẢ YÊU CẦU','Ba tác nhân, các ca sử dụng và dữ liệu nghiệp vụ.',hero,'Chuyển từ phạm vi sản phẩm sang quyền và nghiệp vụ của từng tác nhân.',src3)
s=page('TÁC NHÂN HỆ THỐNG','Giải thích khách hàng có thể đăng ký hồ sơ để trở thành nhà cung cấp sau khi được quản trị viên duyệt.',src3,'Nguồn: Report 3 · Đặc tả yêu cầu')
subtitle(s,'Ba tác nhân tham gia vào vòng đời dịch vụ')
columns(s,[('Khách hàng','Tìm và đặt dịch vụ, theo dõi, thanh toán, đánh giá và gửi khiếu nại.'),('Nhà cung cấp','Nộp hồ sơ, nhận việc, theo dõi lịch, khảo sát, báo giá và gửi ảnh nghiệm thu.'),('Quản trị viên','Duyệt hồ sơ, quản lý danh mục, theo dõi giao dịch và xử lý vụ việc.')],2.11,3.7)
s=page('CA SỬ DỤNG TỔNG QUAN','Đọc mỗi dòng theo tác nhân. Các sơ đồ UML chi tiết ở ba trang tiếp theo và phụ lục dữ liệu.',src3,'Nguồn: Report 3 và sơ đồ từ bản slide Handigo')
subtitle(s,'Đơn dịch vụ kết nối thao tác của cả ba vai trò')
table(s,['Tác nhân','Bắt đầu','Thực hiện','Hoàn tất và hậu kiểm'],[
 ('Khách hàng','Chọn dịch vụ, lịch, địa chỉ','Theo dõi và trao đổi','Thanh toán, đánh giá, khiếu nại'),
 ('Nhà cung cấp','Nhận đề nghị, xác nhận','Cập nhật tiến độ, báo giá nếu cần','Gửi ảnh nghiệm thu'),
 ('Quản trị viên','Duyệt hồ sơ và cấu hình','Theo dõi hoạt động','Xem xét bằng chứng khi có vụ việc')],[2.5,2.9,3.1,3.38],y=2.15,rh=.82,fs=14)
s=page('CA SỬ DỤNG · TÀI KHOẢN','Dùng hai sơ đồ từ bản gốc. Nêu xác thực và quản lý tài khoản theo vai trò.',src3,'Nguồn: Sơ đồ Handigo · Report 3')
two_diagrams(s,[('Xác thực','goc-5-2-0.png'),('Quản lý tài khoản','goc-5-3-0.png')])
s=page('CA SỬ DỤNG · DANH MỤC VÀ ĐƠN HÀNG','Nhấn mạnh luồng đặt, nhận hoặc từ chối đơn và chuyển trạng thái trong phạm vi được phép.',src3,'Nguồn: Sơ đồ Handigo · Report 3')
two_diagrams(s,[('Dịch vụ và danh mục','goc-6-2-0.png'),('Đặt và xử lý đơn','goc-6-3-0.png')])
s=page('CA SỬ DỤNG · THANH TOÁN VÀ TRAO ĐỔI','Thanh toán và ví đi theo nghiệp vụ của đơn. Phản hồi và liên lạc gắn với người dùng hoặc đơn phù hợp.',src3,'Nguồn: Sơ đồ Handigo · Report 3')
two_diagrams(s,[('Thanh toán và tài chính','goc-7-2-0.png'),('Đánh giá và trao đổi','goc-7-3-0.png')])
s=page('CA SỬ DỤNG · VẬN HÀNH HỆ THỐNG','Nêu những thao tác quản trị chính và phân biệt thông báo với các thiết lập hệ thống.',src3,'Nguồn: Sơ đồ Handigo · Report 3')
single_diagram(s,'goc-7-4-0.png',[('Cấu hình','Quản lý nội dung và cấu hình vận hành.'),('Thông báo','Xem và quản lý thông báo hệ thống.'),('Giám sát','Theo dõi dữ liệu vận hành theo quyền quản trị.')])
s=page('THIẾT KẾ DỮ LIỆU · MONGODB','Sơ đồ khái quát theo nghiệp vụ. Quan hệ chi tiết giữa các collection nằm trong bốn trang phụ lục.',src4,'Nguồn: Report 4 · Sơ đồ chi tiết ở phụ lục')
subtitle(s,'Dữ liệu xoay quanh đơn hàng và các bản ghi liên quan')
flow(s,['Tài khoản và hồ sơ','Đơn dịch vụ','Thanh toán và ví','Nghiệm thu và đánh giá'],2.25)
table(s,['Nhóm dữ liệu','Nội dung chính'],[('Trước khi đặt','Tài khoản, hồ sơ nhà cung cấp, địa chỉ, dịch vụ và danh mục'),('Trong khi xử lý','Đơn, điều phối, vị trí, tin nhắn và giao dịch'),('Sau khi xử lý','Ảnh nghiệm thu, đánh giá, khiếu nại và dữ liệu quản trị')],[3.6,8.28],y=3.62,rh=.61,fs=15)
# Thiết kế và AI
divider('THIẾT KẾ\nPHẦN MỀM','04 / THIẾT KẾ PHẦN MỀM','Kiến trúc, phân chia mô-đun và trợ lý AI.','mau-anh-24.jpg','Giải thích cách Web và Mobile chia sẻ một backend, trước khi đi vào trợ lý.',src4)
s=page('KIẾN TRÚC HỆ THỐNG','Kiến trúc ba tầng theo Report 4. REST cho thao tác nghiệp vụ, Socket.IO cho luồng thời gian thực. Các nhãn dịch vụ trên hình lấy từ bản nguồn.',src4,'Nguồn: Sơ đồ kiến trúc Handigo · Report 4')
single_diagram(s,'goc-12-2-0.png',[('Tầng trình bày','Web React và ứng dụng Flutter.'),('Tầng ứng dụng','Express xử lý nghiệp vụ. Socket.IO đồng bộ sự kiện.'),('Dữ liệu và tích hợp','MongoDB Atlas, PayOS, Cloudinary và dịch vụ AI.')])
s=page('SƠ ĐỒ PACKAGE · WEB VÀ BACKEND','Web tổ chức theo trang và tính năng. Backend chia điểm vào API, nghiệp vụ và truy cập dữ liệu thành các nhóm riêng.',src4,'Nguồn: Sơ đồ package Handigo · Report 4')
two_diagrams(s,[('Web React','goc-13-2-0.png'),('Backend Express','goc-13-3-0.png')])
s=page('SƠ ĐỒ PACKAGE · ỨNG DỤNG DI ĐỘNG','Mobile tổ chức theo tính năng, với presentation và data dùng các mô hình domain. Core chứa mạng và chức năng dùng chung.',src4,'Nguồn: Sơ đồ package Handigo · Report 4')
single_diagram(s,'goc-14-1-0.png',[('Presentation','Màn hình, trạng thái giao diện và tương tác.'),('Domain','Mô hình nghiệp vụ của từng tính năng.'),('Data và Core','Truy cập API, dịch vụ mạng và tiện ích dùng chung.')])
s=page('ỨNG DỤNG AI TRONG HANDIGO','Giới thiệu ba ví dụ. Khi demo, tập trung trợ lý đặt dịch vụ và thời điểm khách xác nhận.',src4,'Nguồn: Report 4 và kịch bản demo Handigo')
subtitle(s,'AI hỗ trợ nhập liệu ở những bước cần người dùng kiểm tra')
columns(s,[('Đặt dịch vụ','Trợ lý hiểu nhu cầu, hỏi thêm thông tin và tạo bản xem trước đơn.'),('Báo giá khảo sát','Nhà cung cấp có thể nhập bằng giọng nói để lập bản nháp, sau đó kiểm tra và gửi.'),('OCR hồ sơ','Trích xuất dữ liệu giấy tờ để hỗ trợ nhập hồ sơ nhà cung cấp. Quản trị viên duyệt hồ sơ.')],2.05,3.92)
s=page('DỮ LIỆU ĐẦU VÀO CHO TRỢ LÝ','Ảnh minh họa chỉ là dữ liệu đính kèm để nhà cung cấp xem trong kịch bản demo. Dữ liệu danh mục, lịch và ưu đãi được lấy qua nghiệp vụ.',src4)
subtitle(s,'Trợ lý kết hợp lời mô tả với dữ liệu đặt dịch vụ')
columns(s,[('Nhu cầu của khách','“Máy lạnh phòng ngủ làm lạnh yếu. Tôi muốn vệ sinh sáng mai.”'),('Thông tin cần đối chiếu','Dịch vụ, số lượng, lịch rảnh, địa chỉ đã lưu, ưu đãi và phương thức thanh toán.'),('Kết quả trả về','Bản xem trước có thể chỉnh. Ảnh hiện trạng đi cùng đơn để nhà cung cấp tham khảo.')],2.03,3.8)
s=page('LUỒNG XỬ LÝ YÊU CẦU AI','Minh họa khách đổi giờ từ 9 sang 10 rồi xem lại trước khi xác nhận. Backend xác minh quyền và đầu vào khi thực hiện thao tác.',src4)
subtitle(s,'Khách có thể sửa yêu cầu trước khi tạo đơn')
flow(s,['Mô tả nhu cầu','Hỏi bổ sung','Tra dữ liệu','Xem trước và chỉnh','Khách xác nhận'],2.65)
note_bar(s,'Khi khách xác nhận, backend kiểm tra quyền, dữ liệu và điều kiện đặt trước khi ghi đơn.',4.1)
labels(s,[('Ví dụ trong demo','Đổi giờ hẹn trên bản xem trước, đối chiếu giá và phương thức thanh toán, rồi xác nhận.')],.72,4.92,11.55,1.0)
s=page('ĐIỀU PHỐI VÀ THEO DÕI ĐƠN','Nhà cung cấp phản hồi đề nghị nhận việc. Nếu từ chối hoặc hết thời gian, hệ thống có thể thử tiếp theo điều kiện nghiệp vụ.',src3,'Nguồn: Report 3 và kịch bản demo Handigo')
subtitle(s,'Sau khi tạo đơn, hệ thống gửi đề nghị cho nhà cung cấp phù hợp')
flow(s,['Tạo đơn','Lọc theo khu vực và lịch','Gửi đề nghị','Nhà cung cấp nhận','Theo dõi, trao đổi'],2.62)
labels(s,[('Khi đã nhận đơn','Khách xem trạng thái, vị trí được chia sẻ và trao đổi theo đơn.'),('Khi có ngoại lệ','Quản trị viên có thể mở vụ việc và đối chiếu dữ liệu liên quan.')],.72,4.21,11.65,1.0)
s=page('HAI NHÁNH GIÁ VÀ HẬU KIỂM','Các bước thanh toán cụ thể tùy loại dịch vụ và phương thức thanh toán. Dùng nhánh khảo sát khi hội đồng hỏi về xử lý lỗi chưa xác định.',src3,'Nguồn: Report 3 và kịch bản demo Handigo')
subtitle(s,'Dịch vụ giá cố định và dịch vụ khảo sát có cách chốt giá khác nhau')
table(s,['Nhánh','Luồng chính'],[('Giá cố định','Xem chi phí dự kiến → xác nhận → cung cấp dịch vụ → nghiệm thu'),('Cần khảo sát','Đặt khảo sát → kiểm tra tại chỗ → gửi báo giá → khách phản hồi'),('Hậu kiểm','Lưu trạng thái, trao đổi và ảnh để hỗ trợ xem xét vụ việc')],[3.48,8.4],y=2.14,rh=.81,fs=16)
# Kiểm thử
divider('KIỂM THỬ','05 / KIỂM THỬ','Phạm vi, quy trình và kết quả được ghi trong Report 5.','mau-anh-33.jpg','Giới thiệu số liệu theo nguồn kiểm thử và thừa nhận rõ các ca chưa đạt hoặc chưa có trạng thái.',src5)
s=page('TÀI LIỆU KIỂM THỬ','Các mức kiểm thử, loại ca và công cụ được mô tả trong tài liệu Test Documentation của Report 5. Đợt chạy được tổng hợp trên hai bảng riêng.','https://docs.google.com/document/d/1A6WUinzv9DJpwEZ1oTb5xDK34IfstR1Mm3oMMpUt5D0/edit','Nguồn: Report 5 · Test Documentation')
subtitle(s,'Ưu tiên các luồng nghiệp vụ có nhiều vai trò và tích hợp')
columns(s,[('Phạm vi','Xác thực, tài khoản, dịch vụ, đơn hàng, thanh toán, trao đổi, thông báo và dashboard.'),('Chiến lược','Kiểm tra luồng đúng, dữ liệu lỗi, tình huống biên và phân quyền.'),('Công cụ và mức kiểm thử','Postman, Jira và GitHub. Kiểm thử đơn vị, tích hợp, hệ thống và chấp nhận.')],2.05,3.83)
s=page('QUY TRÌNH KIỂM THỬ','Khi chạy lại, ưu tiên luồng xuyên ba vai trò và kiểm tra hồi quy ở các phần liên quan. Đọc số liệu đợt 1 theo bảng tổng hợp.',src5,'Nguồn: Report 5 · Quy trình kiểm thử')
subtitle(s,'Mỗi lỗi được theo dõi từ lúc ghi nhận đến lần kiểm thử lại')
flow(s,['Thiết kế ca kiểm thử','Chạy ca','Ghi nhận lỗi','Sửa và rà soát','Chạy lại, cập nhật'],2.59)
labels(s,[('Ca chức năng','Đối chiếu kết quả thực tế với yêu cầu và kiểm tra từng vai trò.'),('Ca đơn vị','Xác minh hàm, quy tắc nghiệp vụ và những tình huống biên.')],.75,4.07,11.6,1.12)
s=page('KẾT QUẢ KIỂM THỬ · REPORT 5','Chức năng: Test Statistics đợt 1 ghi 615 tổng, 494 đạt và 121 không đạt. Đơn vị: Statistics ghi 838 ca, 820 đạt, 10 không đạt. Tám ca thuộc OG-TC65 và QV-TC85 chưa xuất hiện trong các cột trạng thái. Hai bảng cập nhật ngày 28/11/2026.',src5+'\n'+srcu,'Nguồn: Report 5 · Test Statistics và Unit Test Statistics')
subtitle(s,'Đợt 1 ghi nhận 494 trên 615 ca chức năng đạt')
table(s,['Chỉ số','Kiểm thử chức năng','Kiểm thử đơn vị'],[
 ('Ca trong báo cáo','615','838'),
 ('Đạt','494','820'),
 ('Không đạt','121','10'),
 ('Chưa có trạng thái trong bảng','0','8'),
 ('Tỷ lệ đạt trên tổng số ca','80,33%','97,85%')],[4.65,3.62,3.61],y=1.88,rh=.61,fs=15)
note_bar(s,'8 ca đơn vị chưa có trạng thái thuộc OG-TC65 và QV-TC85.',5.91)
# Demo và kết luận
s=page('TRÌNH DIỄN HANDIGO','Mở ba phiên theo vai trò. Tạo trực tiếp một đơn vệ sinh máy lạnh. Dùng đơn đã chuẩn bị để tiếp tục nếu chờ ghép hoặc chuyển trạng thái. Chỉ thao tác PayOS trong môi trường thử nghiệm.',src6,'Ảnh giao diện: Report 6 · Software User Guides')
subtitle(s,'Tình huống demo: Đặt lịch vệ sinh máy lạnh')
labels(s,[('Khách hàng','Dùng trợ lý, sửa lịch trên bản xem trước rồi tạo đơn.'),('Nhà cung cấp','Nhận đề nghị, cập nhật tiến độ và gửi ảnh nghiệm thu.'),('Quản trị viên','Mở tình huống khách vắng mặt để xem dữ liệu và bằng chứng.')],.75,2.03,5.65,1.27)
picture(s,'anh-6-9.jpg',6.65,1.86,1.86,3.83,True)
picture(s,'anh-6-154.jpg',8.66,1.86,1.86,3.83,True)
picture(s,'anh-6-270.jpg',10.67,1.86,1.86,3.83,True)
for i,v in enumerate(['Trang chủ','Theo dõi vị trí','Đơn của thợ']): txt(s,v,6.65+i*2.01,5.82,1.86,.44,11,MUTE,True,align=PP_ALIGN.CENTER)
divider('KẾT LUẬN','07 / KẾT LUẬN','Kết quả, giới hạn và hướng phát triển của Handigo.','mau-anh-38.jpg','Tóm tắt theo kết quả, giới hạn và hướng cải thiện. Mời hội đồng đặt câu hỏi.')
s=page('TỔNG KẾT ĐỀ TÀI','Chốt vòng đời đơn, mốc xác nhận AI và khả năng tra cứu bằng chứng. Nêu kết quả kiểm thử còn hạn chế và ưu tiên cải thiện.',src1+'\n'+src5)
subtitle(s,'Handigo nối liền quy trình từ lúc đặt dịch vụ đến hậu kiểm')
columns(s,[('Kết quả','Có luồng xuyên ba vai trò: đặt, nhận, theo dõi, thanh toán, nghiệm thu và xử lý vụ việc.'),('Giới hạn','Đợt 1 còn 121 ca chức năng chưa đạt. Các bước AI, vị trí và thanh toán phụ thuộc dịch vụ tích hợp.'),('Hướng phát triển','Ưu tiên sửa và kiểm thử lại các lỗi trọng yếu, bổ sung kiểm thử hồi quy xuyên vai trò.')],2.12,3.77)
s=new('Mời hội đồng đặt câu hỏi. Mở các sơ đồ dữ liệu ở phụ lục nếu được hỏi về collection hoặc mối liên kết.')
poly(s,[(0,0),(1.32,0),(.72,.77),(0,.77)],GREEN); poly(s,[(11.75,0),(W,0),(W,1.53)],GREEN)
poly(s,[(11.77,7.5),(W,6.18),(W,7.5)],DARK)
picture(s,'truong.png',.67,.72,2.1,.85)
txt(s,'HỎI ĐÁP',.76,2.56,6.1,1.05,51,INK,True,True)
txt(s,'Nhóm SE_39',.79,3.97,5.8,.55,19,MUTE)
picture(s,'anh-6-153.jpg',7.0,.97,5.16,5.51,True)
s=new('Cảm ơn quý thầy cô đã theo dõi và góp ý cho đề tài Handigo.')
poly(s,[(0,0),(1.32,0),(.72,.77),(0,.77)],GREEN); poly(s,[(11.75,0),(W,0),(W,1.53)],GREEN)
poly(s,[(11.77,7.5),(W,6.18),(W,7.5)],DARK)
picture(s,'truong.png',.67,.72,2.1,.85)
txt(s,'XIN CẢM ƠN',.77,2.48,7.0,1.07,51,INK,True,True)
txt(s,'HANDIGO',.79,3.9,5.6,.57,22,GREEN,True,True)
txt(s,'Nhóm SE_39  ·  Đồ án tốt nghiệp',.79,4.74,6.0,.48,17,MUTE)
picture(s,'anh-6-9.jpg',8.2,1.12,3.64,5.55,True)
for title,items in [
 ('PHỤ LỤC · TÀI KHOẢN VÀ DANH MỤC',[('Xác thực và tài khoản','goc-8-2-0.png'),('Dịch vụ và danh mục','goc-8-3-0.png')]),
 ('PHỤ LỤC · ĐƠN HÀNG VÀ TÀI CHÍNH',[('Đặt và điều phối đơn','goc-9-2-0.png'),('Thanh toán, ví và điểm thưởng','goc-9-3-0.png')]),
 ('PHỤ LỤC · TRAO ĐỔI VÀ KHIẾU NẠI',[('Chat thời gian thực và đánh giá','goc-10-2-0.png'),('Khiếu nại và vi phạm','goc-10-3-0.png')]),
 ('PHỤ LỤC · HỆ THỐNG VÀ AI',[('Dashboard và hệ thống','goc-11-2-0.png'),('Collection phục vụ AI','goc-11-3-0.png')])]:
 s=page(title,'Dùng khi hội đồng cần xem sâu hơn về dữ liệu. Sơ đồ chi tiết được giữ từ bản trình chiếu Handigo trước khi chỉnh sửa.',src4,'Nguồn: Sơ đồ dữ liệu của bản bảo vệ Handigo')
 two_diagrams(s,items)
assert len(r.slides)==45, len(r.slides)
r.save(folder/'Handigo_Bao_ve_cap_khoa_SE39.pptx')
