from pathlib import Path
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs' / 'Evaluator_Cheat_Sheet.docx'

def link(par, label, url):
    rel = par.part.relate_to(url, RT.HYPERLINK, is_external=True)
    h = OxmlElement('w:hyperlink'); h.set(qn('r:id'), rel)
    run = OxmlElement('w:r'); prop = OxmlElement('w:rPr')
    color = OxmlElement('w:color'); color.set(qn('w:val'), '1E2D4A'); prop.append(color)
    under = OxmlElement('w:u'); under.set(qn('w:val'), 'single'); prop.append(under)
    run.append(prop); t = OxmlElement('w:t'); t.text = label; run.append(t); h.append(run); par._p.append(h)

def para(doc, text='', boldlead=None, style=None):
    p = doc.add_paragraph(style=style)
    if boldlead:
        p.add_run(boldlead).bold = True
    p.add_run(text)
    return p

def cell(cell, text):
    cell.text = text
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
    for p in cell.paragraphs:
        p.paragraph_format.space_after = Pt(0)

def table(doc, headers, rows, widths):
    t = doc.add_table(rows=1, cols=len(headers)); t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.style = 'Table Grid'
    for i, head in enumerate(headers):
        cell(t.rows[0].cells[i], head)
        t.rows[0].cells[i].width = Inches(widths[i])
        for run in t.rows[0].cells[i].paragraphs[0].runs: run.bold = True
    for row in rows:
        cells = t.add_row().cells
        for i, value in enumerate(row):
            cell(cells[i], value); cells[i].width = Inches(widths[i])
    for row in t.rows:
        for c in row.cells:
            for p in c.paragraphs:
                for r in p.runs: r.font.size = Pt(9)
    return t

doc = Document()
sec = doc.sections[0]; sec.page_height = Inches(11); sec.page_width = Inches(8.5)
sec.top_margin = sec.bottom_margin = sec.left_margin = sec.right_margin = Inches(0.8)
styles = doc.styles
for name in ['Normal','Title','Heading 1','Heading 2']:
    styles[name].font.name = 'Times New Roman'
    styles[name].font.color.rgb = RGBColor(0,0,0)
styles['Normal'].font.size = Pt(10.5)
styles['Normal'].paragraph_format.space_after = Pt(5)
styles['Normal'].paragraph_format.line_spacing = 1.1
styles['Title'].font.size = Pt(18); styles['Title'].font.bold = True
styles['Heading 1'].font.size = Pt(14); styles['Heading 1'].font.bold = True
styles['Heading 1'].paragraph_format.space_before = Pt(13)
styles['Heading 2'].font.size = Pt(11); styles['Heading 2'].font.bold = True
for border in styles['Title'].element.xpath('./w:pPr/w:pBdr/w:bottom'):
    border.set(qn('w:val'), 'nil')

p=doc.add_paragraph(style='Title'); p.add_run('Evaluator Cheat Sheet')
para(doc, 'Hotel and Restaurant Reservation with Tracking System | Faculty demo | 10 December 2026')
para(doc, 'Use this as speaking notes. Show the real screen and say what the system actually does. The prototype is for one property; legal compliance, tax invoicing, identity validation, and production operations still need property review.')

doc.add_heading('30-second introduction', 1)
para(doc, '“Our system connects guest reservations with front desk, restaurant, housekeeping, payment, and admin work. A room booking becomes confirmed after a deposit or full payment is recorded. Guests can track its status; staff can manage arrival, balances, checkout, and exceptions. Dining bookings use table capacity and time availability.”')

doc.add_heading('Features: why, how, and what to show', 1)
table(doc, ['Feature', 'Why it exists', 'Real scenario and demo action'], [
    ('Accounts, email check, privacy consent', 'Link bookings to the right guest and record the privacy notice decision.', 'Register a guest, accept the consent form, open the local verification link, then sign in. Local email links are logged or previewed; they are not delivered to a real inbox.'),
    ('Room search and booking', 'Avoid selling unavailable rooms and show the stay price before payment.', 'Choose dates and guest count; open a room, review the total, then continue to the deposit checkout. A temporary hold is not a confirmed booking.'),
    ('Payment and confirmation', 'Separate a payment attempt from a successful reservation.', 'Complete a configured Xendit checkout, then show “Booking confirmed” and the payment record. If checkout cannot be completed, do not present the hold as confirmed.'),
    ('Senior/PWD card upload', 'Collect benefit evidence for reception review.', 'Upload a JPG/PNG/WebP; show the loading/photo-ready state. One senior upload provisionally changes the price; PWD upload alone does not. Staff reviews the image. The app does not authenticate the ID.'),
    ('My reservations and status', 'Let the guest see the reference, dates, payment, and next step.', 'Open My reservations and one detail page. Show the status history and remaining balance.'),
    ('Front desk, payments, housekeeping', 'Connect booking to a physical room and prevent premature checkout.', 'As staff, assign a clean room, check in, record the remaining payment, check out, then move housekeeping through dirty, cleaning, clean, inspected.'),
    ('Dining and tables', 'Prevent overlapping table use and fit the party size.', 'Book an available time; as restaurant staff mark arrival, assign/seat a table, enter the check, record payment, and complete the visit.'),
    ('Tickets, notifications, admin reports', 'Give guests a traceable concern channel and managers an operations view.', 'Submit a complaint or feedback ticket; show admin response. Open reports, filter dates, and download CSV. Show in-app status notices.'),
], [1.28, 2.0, 3.58])

doc.add_heading('Suggested live demo order', 1)
for line in [
    '1. Guest: register or use a verified demo guest; show privacy consent and the local email verification preview.',
    '2. Guest: search rooms by dates and guest count. Explain availability and the price breakdown.',
    '3. Guest: upload a senior card image. Show the brief photo check and provisional quote; say reception still checks eligibility.',
    '4. Guest: pay the deposit through the configured checkout. Show confirmation and My reservations. If Xendit is unavailable, demonstrate a staff walk-in payment instead and say why.',
    '5. Staff: open the reservation, assign a room, check in, record any outstanding balance, check out, and show housekeeping release.',
    '6. Restaurant: reserve an available table time, then show arrival, seating, check, payment, and completion.',
    '7. Guest/admin: submit a ticket, show its response, then show report filters and a CSV export.',
]: para(doc, line)

doc.add_heading('Laws and standards to mention accurately', 1)
table(doc, ['Reference', 'What to say', 'System connection / limit'], [
    ('Data Privacy Act (RA 10173)', 'Personal data needs a lawful purpose, transparency, proportionate collection, security, and data-subject rights.', 'Privacy notice and consent record; profile privacy requests and admin queue. A consent popup alone does not establish compliance.'),
    ('Expanded Senior Citizens Act (RA 9994) and BIR rules', 'An eligible senior may receive 20% off covered hotel use and VAT exemption when applicable.', 'The quote shows separate discount and VAT-exemption lines. The shared-room equal split is this prototype’s assumption, not a confirmed universal hotel rule.'),
    ('PWD benefits (RA 10754 IRR)', 'Covered lodging can qualify for 20% discount and VAT exemption for an eligible PWD.', 'Public PWD upload stores a card for staff review; it does not automatically recalculate the booking. Staff-assisted benefit entries reflect an external authorized POS.'),
    ('WCAG 2.2 AA', 'A web accessibility guideline, not itself a claim of Philippine legal certification.', 'Keyboard focus, labels, skip link, reduced-motion support, and responsive design are present. Full conformance needs a separate audit.'),
    ('BP 344', 'Philippine accessibility law about physical buildings and facilities.', 'Do not cite BP 344 as proof that this website is legally compliant.'),
], [1.7, 2.45, 2.7])
p=para(doc, 'Sources: ')
for label,url in [
    ('NPC Data Privacy Act', 'https://privacy.gov.ph/Data-Privacy-Act/'),
    ('RA 9994', 'https://lawphil.net/statutes/repacts/ra2010/ra_9994_2010.html'),
    ('BIR RR 7-2010', 'https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/10/55830'),
    ('PWD IRR', 'https://ncda.gov.ph/disability-laws/implementing-rules-and-regulations-irr/irr-of-ra-10754-an-act-expanding-the-benefits-and-privileges-of-persons-with-disability-pwd/'),
    ('WCAG 2.2', 'https://www.w3.org/TR/wcag/'),
    ('BP 344', 'https://lawphil.net/statutes/bataspam/bp1983/bp_344_1983.html'),
]:
    link(p,label,url); p.add_run('; ')

doc.add_heading('Likely evaluator questions', 1)
for q,a in [
    ('Why are there two senior deductions?', 'The 20% benefit reduces the eligible VAT-exclusive room charge. The separate line removes VAT on that eligible charge when VAT applies. They are different benefits, not two discounts.'),
    ('What does “one guest’s share” mean?', 'For a two-guest shared room, this prototype assigns half the room charge to the senior. In the sample, ₱12,800 ÷ 2 = ₱6,400; 20% is ₱1,280. Half of the displayed ₱1,536 tax is ₱768. The displayed total is ₱13,568. Have the property accountant confirm the actual room-rate, tax, and service-charge treatment.'),
    ('Does the card upload prove the ID is valid?', 'No. It checks that a usable image can be uploaded and then stores it for staff review. It does not perform OCR, authenticate the card, or reject a wrong person’s ID automatically.'),
    ('Can a room be confirmed before payment?', 'Public online bookings are timed holds until provider-confirmed deposit payment. Front desk room bookings require a recorded deposit or full payment. The backend blocks manual confirmation without the required payment.'),
    ('Are these official tax invoices?', 'No. The system’s statements and checks are supplementary internal records. The property must use its authorized invoicing and POS process for real tax documents.'),
    ('Is accessibility legally certified?', 'No. The interface includes useful accessibility measures, but WCAG conformance and any applicable legal obligations require a full audit.'),
]:
    para(doc, a, boldlead=q+'  ')

doc.add_heading('Faculty QA: quick proof points', 1)
for line in [
    'Authentication and roles: show valid and invalid sign-in, then try a guest account on a staff URL. Show sign-out.',
    'CRUD and persistence: create a support ticket, update its status/response as admin, refresh, and show the saved result.',
    'Search and filters: use reservation search with a type/status filter; show an empty result and a second page if data allows.',
    'Reports and alerts: change report dates, export CSV, and open the related in-app notice or status history.',
    'Security and errors: show a required-field error, a blocked unauthorized action, and that payment confirmation needs a recorded payment.',
    'Usability: resize to a phone width, tab through a form, and show visible focus and readable error text.',
]: para(doc, line, style='List Bullet')

doc.add_heading('Before the presentation', 1)
for line in [
    'Open the guest, hotel staff, restaurant staff, and admin accounts in advance. Use only sample data.',
    'Verify that PostgreSQL is running and both app servers load. Keep the local verification preview available.',
    'If demonstrating a paid online booking, configure and test Xendit beforehand. Never claim a pending hold is paid.',
    'Prepare one room with clean/inspected status, one open dining slot, and one sample senior-card image.',
    'Keep a backup path: show the staff walk-in payment flow and existing paid reservation when a live provider is unavailable.',
]: para(doc, line, style='List Bullet')

footer = sec.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
footer.add_run('Evaluator speaking notes | Prototype, not production certification').font.size = Pt(8)
OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print(OUT)
