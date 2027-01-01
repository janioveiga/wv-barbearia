from pathlib import Path
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import sys
p=Path(__file__).resolve().parent.parent/'assets'
for font in ['Barlow','Inter']:
    pdfmetrics.registerFont(TTFont(font,str(p/(font+'.ttf'))))
c=Canvas(sys.argv[2],pagesize=(480,812))
c.setTitle('WV • Da agenda ao caixa')
for i,(file,title,line1,line2) in enumerate([
('inicio','O corte das duas','Rafael acabou de fazer um corte de R$ 45. Ele vai pagar','mais tarde. O barbeiro conclui o serviço e deixa o valor em aberto.'),
('pendente','Onde estão os R$ 45?','A barbearia faturou R$ 265 e recebeu R$ 220. Os R$ 45 do corte','aparecem em “A receber dos atendimentos”.'),
('recebido','Rafael pagou. E agora?','O recebido sobe para R$ 265. A pendência zera e o faturamento','continua em R$ 265. O saldo de R$ 180 já desconta R$ 85 de despesas.'),
('reserva','A próxima visita','O cliente escolhe o serviço, o profissional e o horário. Que tal','simular uma reserva com o preço e a duração de um corte seu?')],1):
    c.setFillColorRGB(.94,.93,.90)
    c.rect(0,0,480,812,fill=1,stroke=0)
    c.setFillColorRGB(.06,.06,.06)
    c.setFont('Inter',10)
    c.drawString(24,782,'WV    /    DEMONSTRAÇÃO COM DADOS FICTÍCIOS')
    c.drawRightString(456,782,f'0{i}   /   04')
    c.setFont('Barlow',32)
    c.drawString(24,738,title)
    c.setFont('Inter',12)
    for y,line in [(709,line1),(691,line2)]:
        assert c.stringWidth(line,'Inter',12)<432,line
        c.drawString(24,y,line)
    c.drawImage(str(Path(sys.argv[1])/(file+'.png')),24,44,432,622,preserveAspectRatio=True)
    c.setFont('Inter',9)
    c.drawString(24,19,'Versão piloto    /    Telas ilustrativas sem interação')
    c.showPage()
c.save()
