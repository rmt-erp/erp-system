# Travel & Tour Agency ERP - Module Summary
### Comprehensive B2B + B2C Solution

---

## How B2B and B2C Work Together

In large travel organizations, both B2B (Agency) and B2C (Direct) customers are managed within the **same system** using a unified approach:

| Aspect | B2C (Direct Customer) | B2B (Agency/Agent) |
|--------|----------------------|-------------------|
| **Who they are** | End customers booking directly via website/walk-in | Travel agents/sub-agents booking for their clients |
| **Pricing** | Standard retail pricing | Special contracted/discounted rates |
| **Payment** | Pay upfront (online/cash) | Credit facility with limits |
| **Commission** | None | Earn commission on bookings |
| **Booking Source** | Website, walk-in, phone | Agent portal (same system, different view) |
| **Login** | Customer account (optional) | Agent account with business features |

### Unified Customer Module Design
- Single customer database with `customer_type` field: **"Direct"** or **"Agent"**
- Agents have additional fields: Company name, PAN/GST, credit limit, commission rate
- Same booking flow, different pricing rules applied automatically
- Same login portal with role-based feature visibility

---

# MODULE 1: CRM (Customer Relationship Management)

## Purpose
Manage all customer inquiries, leads, and relationships from first contact to conversion and beyond.

## Key Features

### 1.1 Lead Management
| Feature | Description |
|---------|-------------|
| **Lead Capture** | Create leads manually, import from Excel/CSV, capture from website forms, social media |
| **Lead Qualification** | Score leads as Hot/Warm/Cold, assess budget, validate travel dates, evaluate group size |
| **Lead Assignment** | Auto-assign to sales team using rules (round-robin, territory, skill-based, workload) |
| **Lead Nurturing** | Set follow-up reminders, log all activities (calls/emails/meetings), generate quotations |
| **Lead Conversion** | Convert to customer/booking, mark as lost with reason, or mark dormant for re-engagement |

### 1.2 Customer Management
| Feature | Description |
|---------|-------------|
| **Customer Database** | Store personal info, multiple contacts, travel documents (passport), family members, emergency contacts |
| **Customer Segmentation** | Categorize as VIP/Premium, Regular, First-time, Inactive, Corporate, or Agent |
| **Customer History** | Track all bookings, payments, communications, preferences, and feedback |
| **Customer Analytics** | Calculate lifetime value, booking frequency, preferred destinations, average spending |
| **Loyalty Program** | Points accumulation/redemption, tier management (Silver/Gold/Platinum), special offers |

### 1.3 Communication Hub
| Feature | Description |
|---------|-------------|
| **Email** | Send individual/bulk emails, use templates, track opens/clicks |
| **SMS** | Send individual/bulk SMS via integration, delivery tracking |
| **WhatsApp** | Send messages/documents via WhatsApp Business API |
| **Call Logging** | Record call details, duration, outcomes, link recordings |
| **Unified Timeline** | View all communications in one place, filter, search, export |

### 1.4 Quotation Management
| Feature | Description |
|---------|-------------|
| **Quotation Creation** | Create from package templates or custom, multiple versions (budget/standard/premium) |
| **Pricing** | Dynamic calculation, apply discounts, commission calculation, currency conversion |
| **Tracking** | Monitor sent/viewed status, validity, revision history, approval status |
| **Distribution** | Send via email, download PDF, share on WhatsApp, convert to booking |

### 1.5 Automation & Workflows
- Auto welcome emails for new leads
- Follow-up sequences and reminders
- Birthday/anniversary greetings
- Re-engagement campaigns for inactive customers
- Auto lead assignment based on rules
- Status change triggers and notifications

---

# MODULE 2: TOUR PACKAGE MANAGEMENT

## Purpose
Create, price, and manage tour packages with complete itineraries, pricing variants, and availability.

## Key Features

### 2.1 Package Builder
| Feature | Description |
|---------|-------------|
| **Basic Info** | Package name, code, duration (nights/days), destinations |
| **Itinerary Builder** | Day-by-day schedule with activities, meals, hotels, transport |
| **Inclusions/Exclusions** | Clearly define what's included (hotels, meals, activities, transport) and excluded |
| **Package Gallery** | Upload images for destinations, hotels, activities |
| **Highlights/USP** | Key selling points and unique features |

### 2.2 Package Categories
| Category Type | Examples |
|--------------|----------|
| **By Destination** | Thailand, Dubai, Europe, Domestic |
| **By Theme** | Honeymoon, Adventure, Religious, Family, Corporate |
| **By Duration** | Weekend (2N/3D), Week (5N/6D), Extended (10+ days) |
| **By Budget** | Economy, Standard, Luxury/Premium |

### 2.3 Pricing Management
| Pricing Feature | Description |
|-----------------|-------------|
| **Cost Calculation** | Component-wise (hotel, transport, activities, meals, guide) + fixed + per-person costs |
| **Selling Price** | Base price + markup = selling price with profit tracking |
| **Dynamic Pricing** | Season-based (peak/off-peak), date-specific, early-bird, last-minute |
| **Group Pricing** | Group size slabs, per-person discounts, free pax calculations |
| **Age-based** | Adult, child (with/without bed), infant, senior citizen rates |

### 2.4 Package Variants
- **Budget/Standard/Deluxe** variants of same package
- **Seasonal** variants (summer/winter versions)
- **Group size** variants (couple, family, large group)
- **Customization** options for customers

### 2.5 Availability Management
| Feature | Description |
|---------|-------------|
| **Departure Dates** | Set available, blocked, guaranteed, and on-request dates |
| **Capacity** | Maximum/minimum group size, current bookings, seats available |
| **Seasonal** | Peak/off-peak periods, weather blackouts |
| **Booking Rules** | Advance booking period, cutoff dates, cancellation deadlines |

### 2.6 Package Content
- Marketing title, tagline, short/detailed descriptions
- SEO keywords and highlights
- Media gallery (cover image, destination/hotel/activity photos)
- Terms & conditions, cancellation policy
- FAQs (visa requirements, packing list, health info)

### 2.7 Package Analytics
- Total views, inquiries, bookings, conversion rate
- Revenue, average booking value, profit margins
- Customer segments, repeat booking rate, ratings
- Package comparison and profitability ranking

---

# MODULE 3: BOOKING & RESERVATION SYSTEM

## Purpose
Handle the complete booking lifecycle from creation to post-trip closure.

## Key Features

### 3.1 Booking Creation
| Source | Description |
|--------|-------------|
| **Direct Entry** | Sales team creates booking manually |
| **Lead Conversion** | Convert lead/quotation to booking |
| **Website** | Online bookings imported automatically |
| **Agent Portal** | B2B agents create bookings |

### 3.2 Booking Information
- Package and departure date selection
- Passenger details (adults/children/infants)
- Passport details and emergency contacts
- Room configuration (single/double/triple)
- Special requests and notes

### 3.3 Price Calculation
Automatic calculation of:
- Base package price
- Age-based pricing (adult/child/infant)
- Add-on services
- Discounts (promotional, loyalty, agent)
- Taxes and final total

### 3.4 Booking Status Flow
```
Tentative → Confirmed → Partially Paid → Fully Paid → Completed
                ↓
           Cancelled (with refund processing)
```

### 3.5 Payment Management
| Feature | Description |
|---------|-------------|
| **Collection** | Manual (cash/cheque/bank) and online payments |
| **Schedule** | Deposit → installments → final payment with reminders |
| **Refunds** | Cancellation charges calculation, approval workflow, processing |
| **Reconciliation** | Match payments to bookings, handle discrepancies |
| **Credit Notes** | Issue credits for future bookings |

### 3.6 Cancellation & Amendments
- Full or partial passenger cancellation
- Cancellation charges based on time slabs
- Date changes, name corrections, package modifications
- Amendment charges and re-confirmation
- No-show handling and force majeure exceptions

### 3.7 Resource Allocation
| Resource | Allocation Features |
|----------|---------------------|
| **Hotels** | Assign hotels, room types, room numbers, generate rooming lists |
| **Transport** | Assign vehicles, drivers, seats, generate manifests |
| **Guides** | Allocate tour guides, match language preferences |
| **Activities** | Book time slots, generate activity vouchers |
| **Meals** | Restaurant bookings, dietary preferences, meal vouchers |

### 3.8 Pre-Departure Activities
- Collect passport copies, visa documents, photos, insurance details
- Generate e-tickets, hotel/activity vouchers, itinerary document
- Send final itinerary email with packing list, weather forecast
- Confirm all bookings with hotels, transport, activities
- Schedule pre-departure briefing meeting

### 3.9 Post-Departure Activities
- Daily check-ins during tour, issue logging
- Service delivery tracking (check-ins, activities completed)
- Arrival confirmation and thank you message
- Feedback form sending and review collection
- Final cost reconciliation, vendor payments, booking closure

---

# MODULE 4: INVENTORY & RESOURCE MANAGEMENT

## Purpose
Manage all travel resources including hotels, transport, guides, activities, and equipment.

## Key Features

### 4.1 Hotel Inventory
| Feature | Description |
|---------|-------------|
| **Hotel Master** | Hotel info, location, contacts, star rating, amenities |
| **Room Types** | Categories, occupancy, bed types, amenities, images |
| **Room Allocation** | Total, contracted, blocked, available rooms per date |
| **Rates** | Contracted rates, season pricing, meal plans, extra bed charges |
| **Availability** | Date-wise calendar, stop-sale dates, overbooking alerts |

### 4.2 Transport Inventory
| Feature | Description |
|---------|-------------|
| **Vehicle Master** | Details, type (bus/car/van), capacity, registration, insurance |
| **Ownership** | Company-owned, leased, vendor vehicles, on-demand rentals |
| **Allocation** | Date-wise availability, multi-day reservations, maintenance blocking |
| **Drivers** | Master data, licenses, availability, assignment, ratings |
| **Rates** | Per km, per day, airport transfers, tolls, driver allowances |

### 4.3 Guide & Staff Inventory
| Feature | Description |
|---------|-------------|
| **Guide Master** | Info, languages, specialization, license, contact details |
| **Availability** | Date-wise calendar, tour assignments, leave management |
| **Rates** | Daily/half-day rates, language premium, destination-specific |
| **Tour Managers** | Profiles, international experience, group assignments |
| **Performance** | Customer ratings, feedback, issues, performance reports |

### 4.4 Activity & Attraction Inventory
| Feature | Description |
|---------|-------------|
| **Activity Master** | Name, type, location, duration, restrictions |
| **Capacity** | Max group size, time slot capacity, equipment availability |
| **Scheduling** | Operating hours, time slots, closed dates, peak surcharges |
| **Pricing** | Adult/child prices, group discounts, season pricing |
| **Bookings** | Reserve slots, generate vouchers, track confirmations |

### 4.5 Flight & Train Inventory
| Feature | Description |
|---------|-------------|
| **Flights** | Airline contracts, blocked seats, charter flights, group bookings |
| **Trains** | Routes, class allocation, quota availability, RAC/waitlist |
| **Ticketing** | GDS/API integration, automated booking, PNR tracking |
| **Fare Management** | Published, negotiated, promotional fares, refund rules |

### 4.6 Equipment & Gear
- Equipment master (trekking, water sports, winter, camping, photography)
- Quantity, condition, maintenance schedule
- Allocation and return tracking
- Damage/loss reporting
- Rental rates and security deposits

### 4.7 Inventory Analytics
- Utilization reports (occupancy, vehicle usage, guide workload)
- Availability forecasting and shortage alerts
- Cost analysis and profitability by resource
- Vendor performance scores

---

# MODULE 5: VENDOR & SUPPLIER MANAGEMENT

## Purpose
Manage all external service providers including hotels, transport operators, activity vendors, and DMCs.

## Key Features

### 5.1 Vendor Master
| Feature | Description |
|---------|-------------|
| **Registration** | Basic info, company details, contacts, bank details, tax documents |
| **Categories** | Hotels, transport, activities, DMCs, other services |
| **Classification** | Preferred, Approved, Trial, Blacklisted |
| **Documents** | Registration, tax, licenses, insurance, agreements |
| **Onboarding** | Application, verification, assessment, approval, contract signing |

### 5.2 Contract Management
| Feature | Description |
|---------|-------------|
| **Contract Types** | Annual, seasonal, per-booking, ad-hoc |
| **Rate Management** | Base rates, season rates, volume discounts, special events |
| **Validity** | Start/end dates, auto-renewal, expiry alerts |
| **Amendments** | Rate changes, service changes, term extensions with version control |

### 5.3 Purchase Order Management
| Feature | Description |
|---------|-------------|
| **PO Creation** | Auto-generate from bookings or create manually |
| **PO Types** | Hotel, transport, activity, guide, miscellaneous |
| **Workflow** | Approval routing, budget verification, vendor acknowledgment |
| **Tracking** | Confirmation status, delivery status, invoice matching |

### 5.4 Vendor Communication
- Automated booking confirmation emails
- PO sending and reminders
- Communication log with all interactions
- Vendor portal (view bookings, upload confirmations, submit invoices)
- Alerts for pending confirmations and contract expiry

### 5.5 Invoice & Payment Management
| Feature | Description |
|---------|-------------|
| **Invoice Receipt** | Entry, upload, verification, three-way matching |
| **Approval** | Workflow routing, budget check, manager approval |
| **Payment** | Batch creation, priority, method selection, execution |
| **Payment Terms** | Credit period, advance, installments, post-service |
| **Tracking** | Outstanding payables, due dates, aging reports |
| **Adjustments** | Debit/credit notes, reconciliation |

### 5.6 Vendor Performance
- Service quality ratings from customers
- Reliability metrics (confirmation rate, delivery rate, cancellation rate)
- Cost performance (competitiveness, hidden charges)
- Compliance tracking (contract, documents, safety, legal)
- Periodic reviews and scorecards

### 5.7 Vendor Analytics
- Total spend by vendor and category
- Rate and quality comparison across vendors
- Utilization and seasonal trends
- Risk management (concentration, overdue, expiry)

---

# MODULE 6: DOCUMENT MANAGEMENT

## Purpose
Generate, store, distribute, and manage all business documents.

## Key Features

### 6.1 Document Generation
| Document Type | Examples |
|--------------|----------|
| **Customer Documents** | Quotations, booking confirmations, invoices, receipts, itineraries |
| **Travel Documents** | E-tickets, hotel vouchers, activity vouchers, transport vouchers |
| **Operational** | Rooming lists, transport manifests, POs, briefing sheets, meal vouchers |
| **Legal** | Terms & conditions, cancellation policies, waivers, contracts |
| **Marketing** | Brochures, destination guides, company profile, rate cards |

### 6.2 Template Management
- Design templates with dynamic fields
- Company branding (logo, colors, letterhead)
- Multi-language support
- Version control with rollback
- Variable mapping (customer, booking, package, company data)

### 6.3 Document Storage
| Feature | Description |
|---------|-------------|
| **Organization** | Folder structure, categorization, naming conventions |
| **Upload** | Manual, bulk, drag-drop, email attachments, scan |
| **Linking** | Link to customers, bookings, vendors, packages |
| **Security** | Access permissions, encryption, watermarking, audit trail |

### 6.4 Document Distribution
- Email with attachments or inline viewing
- Download (single, bulk ZIP, expiring links)
- Print management (preview, batch, logs)
- WhatsApp and cloud link sharing
- Customer/vendor portal access

### 6.5 Scanning & OCR
- Scanner and mobile capture integration
- Text extraction from scanned documents
- Passport and invoice OCR
- Auto-categorization and smart filing
- Image enhancement (rotation, de-skew, corrections)

### 6.6 Search & Retrieval
- Quick, advanced, and full-text search
- Filter by type, customer, date, status
- In-browser preview and thumbnails
- Recent documents and favorites

---

# MODULE 7: B2B PARTNER/AGENT MANAGEMENT

## Purpose
Manage travel agent partners with special pricing, commissions, and credit facilities.

## Key Features

### 7.1 Agent Registration & Onboarding
| Feature | Description |
|---------|-------------|
| **Registration** | Company info, owner details, business documents |
| **Verification** | Document verification, background check |
| **Agreement** | Terms acceptance, digital signing |
| **Activation** | Approval workflow, login credentials, training |

### 7.2 Agent Classification
| Tier | Benefits |
|------|----------|
| **Bronze** | Standard agent rates |
| **Silver** | Better rates, some credit |
| **Gold** | Premium rates, higher credit, priority support |
| **Platinum** | Best rates, highest credit, dedicated account manager |

### 7.3 Commission Management
| Feature | Description |
|---------|-------------|
| **Commission Structure** | Percentage or fixed per booking/package |
| **Calculation** | Auto-calculate on booking confirmation |
| **Tracking** | Earned, pending, paid commissions |
| **Settlement** | Periodic payouts, statements |

### 7.4 Credit Management
| Feature | Description |
|---------|-------------|
| **Credit Limit** | Set limit based on agent tier and history |
| **Credit Utilization** | Track bookings against available credit |
| **Alerts** | Low balance, limit reached notifications |
| **Adjustments** | Limit increase/decrease with approval |

### 7.5 Agent-Specific Pricing
- Special contracted rates per agent
- Package-specific discounts
- Seasonal promotional rates
- Volume-based tier pricing

### 7.6 Agent Booking Flow
- Select package and dates
- Add passengers (agent's clients)
- See agent-specific pricing automatically
- Book using credit or pay directly
- Receive confirmation and commission credit

### 7.7 Agent Portal Features (Same System, Different View)
- Dashboard with booking stats and earnings
- Book tours on behalf of clients
- View booking history and status
- Track commission and credit balance
- Download invoices and statements
- Access marketing materials

### 7.8 Agent Performance
- Total bookings and revenue generated
- Commission earned and paid
- Booking patterns and trends
- Customer satisfaction from agent's clients
- Tier upgrade/downgrade evaluation

---

# MODULE 8: ACCOUNTS & FINANCE

## Purpose
Manage all financial transactions, receivables, payables, and accounting.

## Key Features

### 8.1 Accounts Receivable (Customer Payments)
| Feature | Description |
|---------|-------------|
| **Invoice Generation** | Auto-generate from bookings |
| **Payment Collection** | Cash, card, bank transfer, online |
| **Outstanding Tracking** | Due amounts, overdue aging |
| **Payment Reminders** | Automated alerts for pending payments |
| **Receipts** | Generate and send payment receipts |

### 8.2 Accounts Payable (Vendor Payments)
| Feature | Description |
|---------|-------------|
| **Invoice Processing** | Record vendor invoices, verification |
| **Payment Scheduling** | Based on due dates and priorities |
| **Payment Execution** | Bank transfers, cheques |
| **Advance Payments** | Track prepayments to vendors |

### 8.3 General Ledger
- Chart of accounts setup
- Journal entries (manual and auto-generated)
- Ledger maintenance for all accounts
- Trial balance and reconciliation

### 8.4 Banking
| Feature | Description |
|---------|-------------|
| **Bank Accounts** | Multiple account management |
| **Transactions** | Deposits, withdrawals, transfers |
| **Reconciliation** | Match bank statements with records |
| **Cash Management** | Petty cash tracking |

### 8.5 Taxation
- Tax configuration (GST, VAT, service tax)
- Tax calculation on invoices
- Tax reports for filing
- TDS management if applicable

### 8.6 Financial Reports
| Report | Purpose |
|--------|---------|
| **Profit & Loss** | Revenue vs expenses |
| **Balance Sheet** | Assets, liabilities, equity |
| **Cash Flow** | Money movement tracking |
| **Receivables/Payables Aging** | Outstanding analysis |
| **Tax Reports** | For compliance and filing |

### 8.7 Agent Financial Management
- Agent-wise ledger accounts
- Commission calculation and payable tracking
- Credit limit tracking and aging
- Agent statements and reconciliation

---

# MODULE 9: REPORTING & ANALYTICS

## Purpose
Provide insights and visibility into all business operations through dashboards and reports.

## Key Features

### 9.1 Dashboard
| Widget | Information |
|--------|-------------|
| **Sales Overview** | Today's bookings, revenue, leads |
| **Upcoming Departures** | Tours leaving in next 7/30 days |
| **Pending Actions** | Follow-ups due, payments pending, confirmations needed |
| **Quick Stats** | Conversion rate, avg booking value, top packages |

### 9.2 Sales Reports
| Report | Data Covered |
|--------|--------------|
| **Booking Report** | All bookings with filters (date, package, status, agent) |
| **Revenue Report** | Revenue by period, package, destination, agent |
| **Lead Report** | Lead sources, conversion rates, lost reasons |
| **Quotation Report** | Sent, accepted, expired, conversion rate |
| **Sales Team Performance** | Bookings/revenue per salesperson |

### 9.3 Financial Reports
| Report | Data Covered |
|--------|--------------|
| **Collection Report** | Payments received by date, method, booking |
| **Outstanding Report** | Pending receivables with aging |
| **Vendor Payment Report** | Payments made, pending, by vendor |
| **Profit Report** | Package-wise, booking-wise profitability |
| **Commission Report** | Agent commissions earned and paid |

### 9.4 Operational Reports
| Report | Data Covered |
|--------|--------------|
| **Departure Calendar** | Monthly view of all departures |
| **Rooming List** | Passengers per hotel per date |
| **Transport Schedule** | Vehicle and driver allocations |
| **Resource Utilization** | Hotel occupancy, vehicle usage, guide workload |
| **Cancellation Report** | Cancelled bookings with reasons |

### 9.5 Customer Reports
| Report | Data Covered |
|--------|--------------|
| **Customer Database** | All customers with details |
| **Customer Segmentation** | By type, tier, activity status |
| **Repeat Customer Analysis** | Booking frequency and loyalty |
| **Feedback Summary** | Ratings and review analysis |

### 9.6 Marketing Reports
| Report | Data Covered |
|--------|--------------|
| **Lead Source Analysis** | Which sources bring best leads |
| **Package Performance** | Views, inquiries, bookings per package |
| **Campaign Performance** | Email/SMS campaign results |
| **Seasonal Trends** | Booking patterns by season |

### 9.7 Report Features
- Date range and multiple filters
- Export to Excel, PDF
- Scheduled email delivery
- Saved report templates
- Drill-down to details

---

# MODULE 10: USER & ACCESS MANAGEMENT

## Purpose
Control who can access what in the system with role-based permissions.

## Key Features

### 10.1 User Management
| Feature | Description |
|---------|-------------|
| **User Creation** | Create accounts for employees and agents |
| **User Profile** | Name, email, phone, department, photo |
| **Login Credentials** | Username/email and password |
| **Two-Factor Auth** | Optional additional security |
| **User Status** | Active, inactive, suspended |

### 10.2 Role Management
| Example Role | Permissions |
|--------------|-------------|
| **Super Admin** | Full access to everything |
| **Manager** | View all, approve, limited settings |
| **Sales Executive** | Leads, quotations, bookings (own) |
| **Operations** | Resource allocation, vendor communication |
| **Accounts** | Financial transactions, reports |
| **Agent** | Book tours, view own booking/commission |

### 10.3 Permission System
| Permission Type | Examples |
|-----------------|----------|
| **Module Access** | Can access CRM, cannot access Finance |
| **Action Permissions** | Can create, cannot delete |
| **Data Scope** | Can see own data only, or all data |
| **Approval Rights** | Can approve discounts, refunds |

### 10.4 Branch/Location Management
- Define multiple branches/offices
- Assign users to branches
- Branch-wise data visibility
- Consolidated and branch-level reporting

### 10.5 Audit & Logging
| Log Type | Captured Data |
|----------|---------------|
| **Login Logs** | Who logged in when, from where |
| **Activity Logs** | All actions (create, update, delete) |
| **Change History** | What was changed, old value, new value |
| **Access Logs** | What records were viewed |

### 10.6 Security Features
- Password policies (complexity, expiry)
- Session timeout
- IP-based access restrictions (optional)
- Failed login lockout

---

# MODULE 11: SYSTEM SETTINGS

## Purpose
Configure and customize the system behavior and integrations.

## Key Features

### 11.1 Company Setup
| Setting | Description |
|---------|-------------|
| **Company Profile** | Name, logo, address, contact details |
| **Bank Details** | Company bank accounts for invoices |
| **Tax Information** | GST/PAN numbers for documents |
| **Letterhead** | Configure document headers |

### 11.2 Business Configuration
| Setting | Description |
|---------|-------------|
| **Financial Year** | Start month for accounting |
| **Default Currency** | Primary currency |
| **Number Formats** | Lead, booking, invoice number patterns |
| **Tax Rates** | GST percentages |

### 11.3 Cancellation & Policy Settings
| Setting | Description |
|---------|-------------|
| **Cancellation Slabs** | Charges based on days before departure |
| **Amendment Charges** | Fees for date/name changes |
| **No-Show Policy** | Penalty for no-shows |
| **Refund Rules** | Refund modes and timelines |

### 11.4 Email & SMS Configuration
| Setting | Description |
|---------|-------------|
| **Email Server** | SMTP settings for sending emails |
| **SMS Gateway** | API credentials for SMS provider |
| **WhatsApp** | WhatsApp Business API setup |
| **Sender Info** | From name, email, phone for communications |

### 11.5 Payment Gateway Integration
| Setting | Description |
|---------|-------------|
| **Gateway Setup** | Razorpay/Stripe/PayU credentials |
| **Currency Options** | Accepted currencies |
| **Auto-Reconciliation** | Match online payments automatically |

### 11.6 Third-Party Integrations
| Integration | Purpose |
|-------------|---------|
| **Accounting Software** | Sync with Tally/QuickBooks |
| **Website/Booking Engine** | Capture online bookings |
| **GDS/Flight APIs** | Book flights automatically |
| **Google Maps** | Location services |
| **Cloud Storage** | Document backup |

### 11.7 Localization
| Setting | Description |
|---------|-------------|
| **Language** | UI language selection |
| **Date Format** | DD/MM/YYYY or MM/DD/YYYY |
| **Time Zone** | System time zone |
| **Number Format** | Thousands and decimal separators |

### 11.8 Backup & Maintenance
- Scheduled data backups
- Backup restoration
- System health monitoring
- Performance optimization

---

# Summary: Module Interconnections

```
                           ┌─────────────────────┐
                           │   SYSTEM SETTINGS   │
                           │  (Configurations)   │
                           └──────────┬──────────┘
                                      │
        ┌─────────────────────────────┼─────────────────────────────┐
        │                             │                             │
        ▼                             ▼                             ▼
┌───────────────┐           ┌─────────────────┐           ┌─────────────────┐
│     CRM       │           │  USER ACCESS    │           │   REPORTING     │
│   (Leads &    │◄─────────►│  MANAGEMENT     │◄─────────►│   & ANALYTICS   │
│  Customers)   │           │                 │           │                 │
└───────┬───────┘           └─────────────────┘           └─────────────────┘
        │                                                         ▲
        │ Convert Lead                                           │
        ▼                                                         │
┌───────────────┐           ┌─────────────────┐                   │
│ TOUR PACKAGE  │◄─────────►│   BOOKING &     │───────────────────┤
│  MANAGEMENT   │           │  RESERVATION    │                   │
└───────────────┘           └────────┬────────┘                   │
                                     │                             │
        ┌────────────────────────────┼────────────────────────────┤
        │                            │                             │
        ▼                            ▼                             │
┌───────────────┐           ┌─────────────────┐                   │
│  INVENTORY &  │◄─────────►│    VENDOR &     │───────────────────┤
│   RESOURCES   │           │   SUPPLIERS     │                   │
└───────────────┘           └────────┬────────┘                   │
                                     │                             │
                                     ▼                             │
                           ┌─────────────────┐                     │
                           │   ACCOUNTS &    │─────────────────────┘
                           │    FINANCE      │
                           └────────┬────────┘
                                    │
        ┌───────────────────────────┼───────────────────────────┐
        │                           │                           │
        ▼                           ▼                           ▼
┌───────────────┐          ┌─────────────────┐          ┌───────────────┐
│   DOCUMENT    │          │   B2B PARTNER   │          │   (Website)   │
│  MANAGEMENT   │          │   MANAGEMENT    │          │   B2C DIRECT  │
└───────────────┘          └─────────────────┘          └───────────────┘
```

---

# Key Discussion Points for Client

## 1. B2B vs B2C Approach
- **Unified system** with customer type flag
- Agents see agent-specific pricing and features
- Credit and commission only for B2B agents
- Same portal, role-based visibility

## 2. Critical First Modules
1. **User & Access Management** - Foundation
2. **CRM** - Lead to customer flow
3. **Package Management** - Product catalog
4. **Booking & Reservation** - Core transaction
5. **Accounts & Finance** - Money management

## 3. Integration Requirements
- Website for B2C bookings
- Payment gateway
- Email/SMS/WhatsApp
- Optional: Accounting software, GDS

## 4. Customization Options
- Cancellation policies per package
- Commission structures per agent
- Pricing rules and discounts
- Document templates and branding

---

*Document Version: 1.0*  
*Created: February 2, 2026*  
*For: Client Discussion*
