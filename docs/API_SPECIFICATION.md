# Bus Management System - API Specification

**Version:** 2.0
**Base URL:** `/api/v1`
**Authentication:** JWT Bearer Token
**Content-Type:** `application/json`

---

## Table of Contents

1. [Authentication](#1-authentication)
2. [Dashboard](#2-dashboard)
3. [Buses](#3-buses)
4. [Bus Licenses](#4-bus-licenses)
5. [Employees](#5-employees)
6. [Employee Certifications](#6-employee-certifications)
7. [Clients](#7-clients)
8. [Vendors](#8-vendors)
9. [Vendor Bills](#9-vendor-bills)
10. [Contracts](#10-contracts)
11. [Routes](#11-routes)
12. [Trips](#12-trips)
13. [Invoices](#13-invoices)
14. [Maintenance](#14-maintenance)
15. [Fuel Records](#15-fuel-records)
16. [Reports](#16-reports)
17. [Settings](#17-settings)
18. [Error Codes](#18-error-codes)

---

## Response Format

### Success Response
```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8
  }
}
```

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable message",
    "details": { ... }
  }
}
```

### Pagination Query Parameters
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| page | number | 1 | Page number |
| limit | number | 20 | Items per page (max 100) |
| sort | string | -createdAt | Sort field (prefix - for desc) |

---

## 1. Authentication

### POST /auth/login
Login with email and password.

**Request:**
```json
{
  "email": "admin@company.com",
  "password": "password123"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "expiresIn": 900,
    "user": {
      "id": 1,
      "email": "admin@company.com",
      "name": "Admin User"
    }
  }
}
```

**Notes:**
- Access token expires in 15 minutes
- Refresh token set as HTTP-only cookie (7 days)

---

### POST /auth/refresh
Refresh access token using refresh token cookie.

**Response:**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "expiresIn": 900
  }
}
```

---

### POST /auth/logout
Invalidate refresh token and clear cookie.

**Response:**
```json
{
  "success": true,
  "data": {
    "message": "Logged out successfully"
  }
}
```

---

### GET /auth/me
Get current user profile.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "email": "admin@company.com",
    "name": "Admin User",
    "lastLoginAt": "2026-01-14T10:30:00Z"
  }
}
```

---

## 2. Dashboard

### GET /dashboard/stats
Get dashboard statistics.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| period | string | "month", "quarter", "year" (default: month) |

**Response:**
```json
{
  "success": true,
  "data": {
    "revenue": {
      "current": 45000.00,
      "previous": 42000.00,
      "change": 7.14
    },
    "expenses": {
      "current": 28000.00,
      "previous": 26500.00,
      "change": 5.66,
      "breakdown": {
        "maintenance": 8500.00,
        "fuel": 12000.00,
        "parts": 3500.00,
        "insurance": 2500.00,
        "other": 1500.00
      }
    },
    "profit": {
      "current": 17000.00,
      "previous": 15500.00,
      "change": 9.68
    },
    "outstandingInvoices": {
      "count": 12,
      "amount": 18500.00
    },
    "outstandingBills": {
      "count": 5,
      "amount": 6200.00
    },
    "fleet": {
      "total": 15,
      "active": 12,
      "maintenance": 2,
      "inactive": 1
    },
    "tripsThisMonth": 145
  }
}
```

---

### GET /dashboard/alerts
Get all active alerts (licenses, certifications, overdue payments).

**Response:**
```json
{
  "success": true,
  "data": {
    "critical": [
      {
        "type": "LICENSE_EXPIRED",
        "entityType": "bus",
        "entityId": 5,
        "entityName": "Bus ABC-123",
        "message": "MOT license expired on 2026-01-10",
        "expirationDate": "2026-01-10"
      }
    ],
    "warnings": [
      {
        "type": "LICENSE_EXPIRING",
        "entityType": "bus",
        "entityId": 3,
        "entityName": "Bus XYZ-789",
        "message": "Insurance expires in 15 days",
        "expirationDate": "2026-01-29"
      },
      {
        "type": "INVOICE_OVERDUE",
        "entityType": "invoice",
        "entityId": 42,
        "entityName": "INV-2026-0042",
        "message": "Invoice overdue by 35 days",
        "amount": 2500.00,
        "clientName": "School ABC"
      }
    ],
    "info": [
      {
        "type": "CERTIFICATION_EXPIRING",
        "entityType": "employee",
        "entityId": 8,
        "entityName": "John Driver",
        "message": "Driving license expires in 45 days",
        "expirationDate": "2026-02-28"
      }
    ]
  }
}
```

---

### GET /dashboard/upcoming-trips
Get trips for the next 7 days.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| days | number | Number of days ahead (default: 7, max: 30) |

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 156,
      "departureDatetime": "2026-01-15T07:30:00Z",
      "client": { "id": 3, "name": "School ABC" },
      "bus": { "id": 5, "licensePlate": "ABC-123" },
      "driver": { "id": 8, "name": "John Smith" },
      "startLocation": "Nicosia",
      "endLocation": "Limassol",
      "status": "Scheduled"
    }
  ]
}
```

---

## 3. Buses

### GET /buses
List all buses with filtering and pagination.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| status | string | Filter by status |
| manufacturer | string | Filter by manufacturer |
| search | string | Search license plate or VIN |
| includeDeleted | boolean | Include soft-deleted (default: false) |

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "licensePlate": "ABC-123",
      "vinNumber": "WVWZZZ3CZWE123456",
      "manufacturer": "Mercedes",
      "model": "Sprinter 516",
      "capacity": 22,
      "currentMileage": 145000,
      "status": "Active",
      "licenseStatus": "Valid",
      "nextLicenseExpiry": "2026-06-15"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 15 }
}
```

---

### GET /buses/:id
Get single bus with full details.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "licensePlate": "ABC-123",
    "vinNumber": "WVWZZZ3CZWE123456",
    "manufacturer": "Mercedes",
    "model": "Sprinter 516",
    "dateProduced": "2020-03-15",
    "capacity": 22,
    "currentMileage": 145000,
    "status": "Active",
    "purchaseDate": "2020-05-01",
    "purchaseCost": 65000.00,
    "notes": "Main school bus",
    "createdAt": "2020-05-01T10:00:00Z",
    "updatedAt": "2026-01-10T15:30:00Z",
    "licenses": [
      {
        "id": 1,
        "licenseType": "MOT",
        "expirationDate": "2026-06-15",
        "status": "Valid"
      }
    ],
    "stats": {
      "totalTrips": 523,
      "totalRevenue": 78450.00,
      "totalMaintenanceCost": 12500.00,
      "totalFuelCost": 18200.00,
      "profitability": 47750.00
    }
  }
}
```

---

### POST /buses
Create a new bus.

**Request:**
```json
{
  "licensePlate": "NEW-456",
  "vinNumber": "WVWZZZ3CZWE789012",
  "manufacturer": "Mercedes",
  "model": "Sprinter 519",
  "dateProduced": "2024-01-15",
  "capacity": 24,
  "currentMileage": 0,
  "status": "Active",
  "purchaseDate": "2024-02-01",
  "purchaseCost": 72000.00,
  "notes": "New acquisition"
}
```

**Validation Rules:**
- `licensePlate`: Required, unique, max 20 chars
- `vinNumber`: Required, unique, exactly 17 chars
- `manufacturer`: Required, max 100 chars
- `model`: Required, max 100 chars
- `capacity`: Required, integer, min 1, max 100
- `currentMileage`: Optional, integer, min 0
- `status`: Optional, enum (Active, Inactive, Under_Maintenance)
- `purchaseCost`: Optional, decimal, min 0

---

### PUT /buses/:id
Update a bus.

**Request:** Same as POST (all fields optional)

---

### DELETE /buses/:id
Soft delete a bus.

**Response:**
```json
{
  "success": true,
  "data": {
    "message": "Bus deleted successfully"
  }
}
```

**Business Rules:**
- Cannot delete if bus has future scheduled trips
- Soft delete (sets deletedAt timestamp)

---

### GET /buses/:id/financials
Get financial summary for a bus.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| startDate | date | Start of period |
| endDate | date | End of period |

**Response:**
```json
{
  "success": true,
  "data": {
    "period": {
      "start": "2026-01-01",
      "end": "2026-01-31"
    },
    "revenue": 8500.00,
    "expenses": {
      "maintenance": 1200.00,
      "fuel": 2100.00,
      "parts": 350.00,
      "other": 150.00,
      "total": 3800.00
    },
    "profit": 4700.00,
    "tripsCount": 32,
    "avgRevenuePerTrip": 265.63
  }
}
```

---

## 4. Bus Licenses

### GET /buses/:busId/licenses
Get all licenses for a bus.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "licenseType": "MOT",
      "issueDate": "2025-06-15",
      "expirationDate": "2026-06-15",
      "documentNumber": "MOT-2025-12345",
      "issuingAuthority": "Ministry of Transport",
      "cost": 150.00,
      "status": "Valid",
      "documentFile": "https://storage.example.com/docs/mot-123.pdf",
      "daysUntilExpiry": 152
    }
  ]
}
```

---

### POST /buses/:busId/licenses
Create/update a license for a bus.

**Request:**
```json
{
  "licenseType": "MOT",
  "issueDate": "2026-06-15",
  "expirationDate": "2027-06-15",
  "documentNumber": "MOT-2026-54321",
  "issuingAuthority": "Ministry of Transport",
  "cost": 160.00,
  "notes": "Annual renewal"
}
```

**Notes:**
- If license of same type exists, it updates the existing one
- Document file uploaded separately via `/buses/:busId/licenses/:licenseId/document`

---

### PUT /buses/:busId/licenses/:licenseId
Update a specific license.

---

### POST /buses/:busId/licenses/:licenseId/document
Upload license document.

**Request:** `multipart/form-data`
- `file`: PDF file (max 10MB)

**Response:**
```json
{
  "success": true,
  "data": {
    "documentFile": "https://storage.example.com/docs/mot-new.pdf"
  }
}
```

---

### GET /licenses
Get all licenses across fleet (for license management view).

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| licenseType | string | Filter by type |
| status | string | Filter by status |
| expiringWithinDays | number | Licenses expiring within N days |

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "bus": { "id": 1, "licensePlate": "ABC-123" },
      "licenseType": "MOT",
      "expirationDate": "2026-06-15",
      "status": "Valid",
      "daysUntilExpiry": 152
    }
  ]
}
```

---

## 5. Employees

### GET /employees
List all employees.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| role | string | Filter by role (Driver, Escort, Maintenance_Employee) |
| status | string | Filter by status |
| search | string | Search by name, email, phone |

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "firstName": "John",
      "lastName": "Smith",
      "email": "john@example.com",
      "phone": "+357 99 123456",
      "role": "Driver",
      "hireDate": "2020-03-15",
      "status": "Active",
      "certificationStatus": "Valid",
      "nextCertificationExpiry": "2026-08-15"
    }
  ]
}
```

---

### GET /employees/:id
Get single employee with full details.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "firstName": "John",
    "lastName": "Smith",
    "email": "john@example.com",
    "phone": "+357 99 123456",
    "role": "Driver",
    "hireDate": "2020-03-15",
    "status": "Active",
    "notes": "Experienced driver",
    "certifications": [
      {
        "id": 1,
        "certificationType": "Professional_Driving_Licence",
        "expirationDate": "2026-08-15",
        "status": "Valid"
      }
    ],
    "stats": {
      "totalTrips": 312,
      "tripsThisMonth": 18,
      "activeContracts": 2
    }
  }
}
```

---

### POST /employees
Create a new employee.

**Request:**
```json
{
  "firstName": "Maria",
  "lastName": "Georgiou",
  "email": "maria@example.com",
  "phone": "+357 99 654321",
  "role": "Escort",
  "hireDate": "2026-01-15",
  "status": "Active",
  "notes": "New escort"
}
```

---

### PUT /employees/:id
Update an employee.

---

### DELETE /employees/:id
Soft delete an employee.

**Business Rules:**
- Cannot delete if employee has future scheduled trips

---

### GET /employees/:id/availability
Get employee availability calendar.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| startDate | date | Start of range |
| endDate | date | End of range |

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "date": "2026-01-20",
      "status": "Holiday",
      "notes": "Annual leave"
    },
    {
      "date": "2026-01-21",
      "status": "Holiday",
      "notes": "Annual leave"
    }
  ]
}
```

---

### POST /employees/:id/availability
Set availability for dates.

**Request:**
```json
{
  "dates": ["2026-01-20", "2026-01-21"],
  "status": "Holiday",
  "notes": "Annual leave"
}
```

---

## 6. Employee Certifications

### GET /employees/:employeeId/certifications
Get all certifications for an employee.

---

### POST /employees/:employeeId/certifications
Create/update a certification.

**Request:**
```json
{
  "certificationType": "Professional_Driving_Licence",
  "issueDate": "2021-08-15",
  "expirationDate": "2026-08-15",
  "documentNumber": "DL-123456",
  "issuingAuthority": "Road Transport Dept"
}
```

---

### GET /certifications
Get all certifications across employees (for certification management).

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| role | string | Filter by employee role |
| certificationType | string | Filter by type |
| status | string | Filter by status |
| expiringWithinDays | number | Expiring within N days |

---

## 7. Clients

### GET /clients
List all clients.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| billingType | string | Filter by billing type |
| search | string | Search by name, email, VAT |
| hasOutstanding | boolean | Only clients with unpaid invoices |

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "School ABC",
      "vatNumber": "CY12345678X",
      "contactPerson": "Mr. Papadopoulos",
      "billingType": "Monthly",
      "outstandingBalance": 4500.00,
      "totalTrips": 156
    }
  ]
}
```

---

### GET /clients/:id
Get single client with full details.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "School ABC",
    "vatNumber": "CY12345678X",
    "email": "info@schoolabc.cy",
    "phone": "+357 22 123456",
    "address": "123 Main Street",
    "city": "Nicosia",
    "postalCode": "1000",
    "country": "Cyprus",
    "contactPerson": "Mr. Papadopoulos",
    "billingType": "Monthly",
    "defaultPaymentTermsDays": 30,
    "notes": "Long-term client since 2018",
    "stats": {
      "totalRevenue": 125000.00,
      "revenueThisYear": 45000.00,
      "outstandingBalance": 4500.00,
      "avgDaysToPayment": 28,
      "activeContracts": 1,
      "totalTrips": 523
    }
  }
}
```

---

### POST /clients
Create a new client.

**Request:**
```json
{
  "name": "New Company Ltd",
  "vatNumber": "CY98765432X",
  "email": "info@newcompany.cy",
  "phone": "+357 22 987654",
  "address": "456 Business Ave",
  "city": "Limassol",
  "postalCode": "3000",
  "country": "Cyprus",
  "contactPerson": "Ms. Andreou",
  "billingType": "Per_Trip",
  "defaultPaymentTermsDays": 15
}
```

---

### PUT /clients/:id
Update a client.

---

### DELETE /clients/:id
Soft delete a client.

**Business Rules:**
- Cannot delete if client has unpaid invoices
- Cannot delete if client has active contracts

---

### GET /clients/:id/invoices
Get all invoices for a client.

---

### GET /clients/:id/trips
Get all trips for a client.

---

### GET /clients/:id/contracts
Get all contracts for a client.

---

## 8. Vendors

### GET /vendors
List all vendors.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| serviceType | string | Filter by service type |
| search | string | Search by name |

---

### GET /vendors/:id
Get single vendor with full details and bill history.

---

### POST /vendors
Create a new vendor.

**Request:**
```json
{
  "name": "Auto Repair Shop",
  "vatNumber": "CY11111111X",
  "email": "info@autorepair.cy",
  "phone": "+357 22 111111",
  "address": "789 Industrial Zone",
  "city": "Nicosia",
  "postalCode": "1000",
  "contactPerson": "Mr. Mechanic",
  "serviceTypes": ["Mechanic", "Auto_Parts"],
  "paymentTerms": "Net 30"
}
```

---

### PUT /vendors/:id
Update a vendor.

---

### DELETE /vendors/:id
Soft delete a vendor.

---

## 9. Vendor Bills

### GET /vendor-bills
List all vendor bills.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| vendorId | number | Filter by vendor |
| busId | number | Filter by bus |
| billType | string | Filter by type |
| paymentStatus | string | Filter by status |
| startDate | date | Bill date from |
| endDate | date | Bill date to |
| overdue | boolean | Only overdue bills |

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "billNumber": "INV-2026-001",
      "vendor": { "id": 1, "name": "Auto Repair Shop" },
      "bus": { "id": 1, "licensePlate": "ABC-123" },
      "billDate": "2026-01-10",
      "dueDate": "2026-02-10",
      "billType": "Maintenance",
      "totalAmount": 850.00,
      "paymentStatus": "Unpaid",
      "isOverdue": false
    }
  ]
}
```

---

### GET /vendor-bills/:id
Get single vendor bill with line items and payments.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "billNumber": "INV-2026-001",
    "vendor": { "id": 1, "name": "Auto Repair Shop" },
    "bus": { "id": 1, "licensePlate": "ABC-123" },
    "maintenanceRecord": { "id": 5, "maintenanceType": "Oil_Change" },
    "billDate": "2026-01-10",
    "dueDate": "2026-02-10",
    "billType": "Maintenance",
    "description": "Regular maintenance service",
    "lineItems": [
      {
        "id": 1,
        "description": "Oil change",
        "quantity": 1,
        "unitPrice": 150.00,
        "totalPrice": 150.00
      },
      {
        "id": 2,
        "description": "Oil filter",
        "quantity": 1,
        "unitPrice": 45.00,
        "totalPrice": 45.00
      },
      {
        "id": 3,
        "description": "Labor (2 hours)",
        "quantity": 2,
        "unitPrice": 60.00,
        "totalPrice": 120.00
      }
    ],
    "subtotal": 315.00,
    "vatRate": 19.00,
    "vatAmount": 59.85,
    "totalAmount": 374.85,
    "payments": [],
    "amountPaid": 0,
    "amountDue": 374.85,
    "paymentStatus": "Unpaid"
  }
}
```

---

### POST /vendor-bills
Create a new vendor bill.

**Request:**
```json
{
  "vendorId": 1,
  "busId": 1,
  "maintenanceRecordId": 5,
  "billNumber": "INV-2026-002",
  "billDate": "2026-01-15",
  "dueDate": "2026-02-15",
  "billType": "Maintenance",
  "description": "Brake service",
  "lineItems": [
    {
      "description": "Brake pads (front)",
      "quantity": 2,
      "unitPrice": 85.00
    },
    {
      "description": "Brake fluid",
      "quantity": 1,
      "unitPrice": 25.00
    },
    {
      "description": "Labor",
      "quantity": 1.5,
      "unitPrice": 60.00
    }
  ],
  "vatRate": 19.00,
  "notes": "Urgent repair"
}
```

**Business Rules:**
- `subtotal` calculated from line items
- `vatAmount` calculated from subtotal × vatRate
- `totalAmount` calculated from subtotal + vatAmount
- Duplicate check: (vendorId, billNumber) must be unique

---

### PUT /vendor-bills/:id
Update a vendor bill.

**Business Rules:**
- Cannot update if fully paid

---

### DELETE /vendor-bills/:id
Soft delete a vendor bill.

**Business Rules:**
- Cannot delete if has payments

---

### POST /vendor-bills/:id/payments
Record a payment for a vendor bill.

**Request:**
```json
{
  "amount": 200.00,
  "paymentDate": "2026-01-20",
  "paymentMethod": "Bank_Transfer",
  "reference": "TRF-123456",
  "notes": "Partial payment"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "payment": {
      "id": 1,
      "amount": 200.00,
      "paymentDate": "2026-01-20",
      "paymentMethod": "Bank_Transfer"
    },
    "bill": {
      "amountPaid": 200.00,
      "amountDue": 174.85,
      "paymentStatus": "Partially_Paid"
    }
  }
}
```

---

### GET /vendor-bills/:id/payments
Get payment history for a bill.

---

## 10. Contracts

### GET /contracts
List all contracts.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| clientId | number | Filter by client |
| status | string | Filter by status |
| contractType | string | Filter by type |

---

### GET /contracts/:id
Get single contract with assignments.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "contractNumber": "SCH-2025-001",
    "contractName": "School ABC - Season 2025-2026",
    "client": { "id": 1, "name": "School ABC" },
    "startDate": "2025-09-01",
    "endDate": "2026-06-30",
    "contractType": "School_Season",
    "contractValue": 45000.00,
    "depositAmount": 5000.00,
    "depositReceivedDate": "2025-08-15",
    "billingFrequency": "Monthly",
    "status": "Active",
    "busAssignments": [
      { "bus": { "id": 1, "licensePlate": "ABC-123" } },
      { "bus": { "id": 2, "licensePlate": "DEF-456" } }
    ],
    "employeeAssignments": [
      { "employee": { "id": 1, "name": "John Smith" }, "role": "Driver" },
      { "employee": { "id": 5, "name": "Maria Costa" }, "role": "Escort" }
    ],
    "stats": {
      "totalTrips": 180,
      "totalInvoiced": 32000.00,
      "totalPaid": 28000.00
    }
  }
}
```

---

### POST /contracts
Create a new contract.

**Request:**
```json
{
  "contractNumber": "SCH-2026-001",
  "contractName": "School XYZ - Season 2026-2027",
  "clientId": 2,
  "startDate": "2026-09-01",
  "endDate": "2027-06-30",
  "contractType": "School_Season",
  "contractValue": 52000.00,
  "depositAmount": 6000.00,
  "billingFrequency": "Monthly",
  "status": "Draft"
}
```

---

### PUT /contracts/:id
Update a contract.

---

### DELETE /contracts/:id
Delete a contract.

**Business Rules:**
- Cannot delete Active contracts
- Cannot delete if has trips or invoices

---

### POST /contracts/:id/buses
Assign a bus to contract.

**Request:**
```json
{
  "busId": 3
}
```

---

### DELETE /contracts/:id/buses/:busId
Remove bus from contract.

---

### POST /contracts/:id/employees
Assign an employee to contract.

**Request:**
```json
{
  "employeeId": 2,
  "role": "Driver"
}
```

---

### DELETE /contracts/:id/employees/:employeeId
Remove employee from contract.

---

## 11. Routes

### GET /routes
List all routes.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| status | string | Filter by status |
| search | string | Search by name or code |

---

### GET /routes/:id
Get single route with stops.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "routeName": "Nicosia - Limassol",
    "routeCode": "NIC-LIM",
    "startLocation": "Nicosia Central",
    "endLocation": "Limassol Port",
    "distanceKm": 85.5,
    "estimatedDurationMinutes": 75,
    "basePrice": 450.00,
    "pricePerKm": 5.26,
    "status": "Active",
    "stops": [
      {
        "id": 1,
        "stopOrder": 1,
        "locationName": "Nicosia Central",
        "estimatedArrivalOffsetMinutes": 0,
        "isPickup": true,
        "isDropoff": false
      },
      {
        "id": 2,
        "stopOrder": 2,
        "locationName": "Larnaca Junction",
        "estimatedArrivalOffsetMinutes": 30,
        "isPickup": true,
        "isDropoff": true
      },
      {
        "id": 3,
        "stopOrder": 3,
        "locationName": "Limassol Port",
        "estimatedArrivalOffsetMinutes": 75,
        "isPickup": false,
        "isDropoff": true
      }
    ]
  }
}
```

---

### POST /routes
Create a new route.

**Request:**
```json
{
  "routeName": "Airport Express",
  "routeCode": "APT-EXP",
  "startLocation": "Nicosia",
  "endLocation": "Larnaca Airport",
  "distanceKm": 52.0,
  "estimatedDurationMinutes": 45,
  "basePrice": 280.00,
  "status": "Active"
}
```

---

### PUT /routes/:id
Update a route.

---

### POST /routes/:id/stops
Add a stop to route.

**Request:**
```json
{
  "stopOrder": 2,
  "locationName": "Aglantzia",
  "estimatedArrivalOffsetMinutes": 15,
  "isPickup": true,
  "isDropoff": false
}
```

---

### PUT /routes/:id/stops/:stopId
Update a stop.

---

### DELETE /routes/:id/stops/:stopId
Remove a stop.

---

## 12. Trips

### GET /trips
List all trips.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| startDate | date | Filter from date |
| endDate | date | Filter to date |
| clientId | number | Filter by client |
| busId | number | Filter by bus |
| driverId | number | Filter by driver |
| contractId | number | Filter by contract |
| status | string | Filter by status |
| uninvoiced | boolean | Only uninvoiced trips |

---

### GET /trips/:id
Get single trip with full details.

---

### POST /trips
Create a new trip.

**Request:**
```json
{
  "tripType": "Predefined_Route",
  "routeId": 1,
  "contractId": 1,
  "busId": 1,
  "driverId": 1,
  "escortId": 5,
  "clientId": 1,
  "departureDatetime": "2026-01-20T07:30:00Z",
  "arrivalDatetime": "2026-01-20T09:00:00Z",
  "startLocation": "Nicosia",
  "endLocation": "Limassol",
  "passengersCount": 18,
  "isRoundTrip": true,
  "returnDepartureDatetime": "2026-01-20T15:00:00Z",
  "returnArrivalDatetime": "2026-01-20T16:30:00Z",
  "tripPrice": 450.00,
  "notes": "School field trip"
}
```

**Validation Rules:**
- `busId`: Must be Active status, no scheduling conflict
- `driverId`: Must have valid certifications, no scheduling conflict
- `escortId`: If provided, must have valid certifications
- `passengersCount`: Must not exceed bus capacity
- `departureDatetime`: Must be in the future for new trips
- `arrivalDatetime`: Must be after departureDatetime

**Error Responses:**
```json
{
  "success": false,
  "error": {
    "code": "DRIVER_UNAVAILABLE",
    "message": "Driver has a conflicting trip",
    "details": {
      "conflictingTripId": 145,
      "conflictingTime": "2026-01-20T08:00:00Z"
    }
  }
}
```

---

### PUT /trips/:id
Update a trip.

**Business Rules:**
- Cannot update Completed or Cancelled trips
- Cannot update if already invoiced (except notes)

---

### DELETE /trips/:id
Delete a trip.

**Business Rules:**
- Cannot delete Completed trips
- Cannot delete if invoiced

---

### POST /trips/:id/complete
Mark trip as completed.

**Request:**
```json
{
  "actualArrivalDatetime": "2026-01-20T09:15:00Z",
  "notes": "Arrived 15 minutes late due to traffic"
}
```

---

### POST /trips/:id/cancel
Cancel a trip.

**Request:**
```json
{
  "cancellationReason": "Client requested cancellation"
}
```

---

### GET /trip-templates
List recurring trip templates.

---

### POST /trip-templates
Create a recurring trip template.

**Request:**
```json
{
  "templateName": "School ABC - Morning Route",
  "routeId": 1,
  "contractId": 1,
  "busId": 1,
  "driverId": 1,
  "escortId": 5,
  "clientId": 1,
  "startLocation": "Nicosia",
  "endLocation": "School ABC",
  "departureTime": "07:30",
  "arrivalTime": "08:15",
  "passengersCount": 22,
  "tripPrice": 120.00,
  "recurrencePattern": "Weekdays",
  "effectiveStartDate": "2026-01-20",
  "effectiveEndDate": "2026-06-30"
}
```

---

### POST /trip-templates/:id/generate
Generate trips from template.

**Request:**
```json
{
  "startDate": "2026-02-01",
  "endDate": "2026-02-28"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "generatedCount": 20,
    "trips": [
      { "id": 200, "departureDatetime": "2026-02-01T07:30:00Z" },
      { "id": 201, "departureDatetime": "2026-02-02T07:30:00Z" }
    ]
  }
}
```

---

## 13. Invoices

### GET /invoices
List all invoices.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| clientId | number | Filter by client |
| contractId | number | Filter by contract |
| paymentStatus | string | Filter by status |
| invoiceType | string | Filter by type |
| startDate | date | Invoice date from |
| endDate | date | Invoice date to |
| overdue | boolean | Only overdue invoices |

---

### GET /invoices/:id
Get single invoice with line items and payments.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "invoiceNumber": "INV-2026-0001",
    "client": {
      "id": 1,
      "name": "School ABC",
      "vatNumber": "CY12345678X",
      "address": "123 Main Street",
      "city": "Nicosia"
    },
    "contract": { "id": 1, "contractName": "School Season 2025-2026" },
    "invoiceDate": "2026-01-31",
    "dueDate": "2026-02-28",
    "invoiceType": "Auto_Generated",
    "billingPeriodStart": "2026-01-01",
    "billingPeriodEnd": "2026-01-31",
    "lineItems": [
      {
        "id": 1,
        "description": "School transport - January 2026",
        "serviceDate": "2026-01-31",
        "bus": { "licensePlate": "ABC-123" },
        "driver": { "name": "John Smith" },
        "quantity": 22,
        "unitPrice": 120.00,
        "totalPrice": 2640.00
      }
    ],
    "subtotal": 2640.00,
    "vatRate": 19.00,
    "vatAmount": 501.60,
    "totalAmount": 3141.60,
    "payments": [
      {
        "id": 1,
        "amount": 1500.00,
        "paymentDate": "2026-02-15",
        "paymentMethod": "Bank_Transfer"
      }
    ],
    "amountPaid": 1500.00,
    "amountDue": 1641.60,
    "paymentStatus": "Partially_Paid"
  }
}
```

---

### POST /invoices
Create a manual invoice.

**Request:**
```json
{
  "clientId": 1,
  "contractId": 1,
  "invoiceDate": "2026-01-31",
  "dueDate": "2026-02-28",
  "invoiceType": "Manual",
  "lineItems": [
    {
      "description": "Charter service - Event transport",
      "serviceDate": "2026-01-25",
      "busId": 1,
      "driverId": 1,
      "quantity": 1,
      "unitPrice": 850.00
    }
  ],
  "vatRate": 19.00,
  "notes": "Corporate event transport"
}
```

**Business Rules:**
- Invoice number auto-generated from settings
- Increments `company_settings.next_invoice_number`

---

### POST /invoices/generate
Auto-generate invoice from trips.

**Request:**
```json
{
  "clientId": 1,
  "contractId": 1,
  "startDate": "2026-01-01",
  "endDate": "2026-01-31",
  "tripIds": [150, 151, 152, 153],
  "dueDate": "2026-02-28",
  "vatRate": 19.00
}
```

**Notes:**
- If `tripIds` not provided, finds all uninvoiced trips in date range
- Returns preview first, then confirm to create

---

### PUT /invoices/:id
Update an invoice.

**Business Rules:**
- Cannot update if Paid or Cancelled
- Cannot change invoice number

---

### DELETE /invoices/:id
Soft delete an invoice.

**Business Rules:**
- Cannot delete if has payments
- Creates Credit Note instead if paid

---

### POST /invoices/:id/payments
Record a payment.

**Request:**
```json
{
  "amount": 1641.60,
  "paymentDate": "2026-02-28",
  "paymentMethod": "Bank_Transfer",
  "reference": "TRF-789012"
}
```

---

### POST /invoices/:id/credit-note
Create a credit note for an invoice.

**Request:**
```json
{
  "reason": "Service cancellation",
  "lineItems": [
    {
      "description": "Credit for cancelled trip",
      "quantity": -1,
      "unitPrice": 120.00
    }
  ]
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "creditNote": {
      "id": 50,
      "invoiceNumber": "INV-2026-0050",
      "invoiceType": "Credit_Note",
      "relatedInvoiceId": 1,
      "totalAmount": -142.80
    }
  }
}
```

---

### GET /invoices/:id/pdf
Generate and download invoice PDF.

**Response:** PDF file stream

---

## 14. Maintenance

### GET /maintenance
List all maintenance records.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| busId | number | Filter by bus |
| maintenanceType | string | Filter by type |
| status | string | Filter by status |
| startDate | date | From date |
| endDate | date | To date |

---

### GET /maintenance/:id
Get single maintenance record.

---

### POST /maintenance
Create a maintenance record.

**Request:**
```json
{
  "busId": 1,
  "maintenanceType": "Oil_Change",
  "scheduledDate": "2026-02-01",
  "mileageAtService": 150000,
  "description": "Regular oil change",
  "vendorId": 1,
  "estimatedCost": 250.00,
  "nextServiceMileage": 160000,
  "nextServiceDate": "2026-05-01"
}
```

---

### PUT /maintenance/:id
Update a maintenance record.

---

### POST /maintenance/:id/complete
Mark maintenance as completed.

**Request:**
```json
{
  "completedDate": "2026-02-01",
  "actualCost": 275.00,
  "mileageAtService": 150250,
  "partsReplaced": ["Oil filter", "5L Engine oil"],
  "laborHours": 1.5,
  "notes": "Found minor leak, fixed"
}
```

---

## 15. Fuel Records

### GET /fuel
List all fuel records.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| busId | number | Filter by bus |
| startDate | date | From date |
| endDate | date | To date |
| source | string | Filter by source (Excel_Upload, Manual_Entry) |

---

### POST /fuel
Create a manual fuel record.

**Request:**
```json
{
  "busId": 1,
  "date": "2026-01-15",
  "fuelQuantityLiters": 85.5,
  "costPerLiter": 1.45,
  "mileageAtRefuel": 151200,
  "fuelStation": "Shell Nicosia",
  "driverId": 1
}
```

**Notes:**
- `totalCost` calculated automatically
- Updates `bus.currentMileage` if higher

---

### POST /fuel/upload
Upload fuel data from Excel.

**Request:** `multipart/form-data`
- `file`: Excel/CSV file

**Expected columns:**
- Bus (license plate or ID)
- Date
- Liters
- Cost per liter OR Total cost
- Mileage (optional)

**Response:**
```json
{
  "success": true,
  "data": {
    "uploadId": 15,
    "fileName": "fuel_january_2026.xlsx",
    "preview": {
      "totalRows": 150,
      "validRows": 148,
      "invalidRows": 2,
      "errors": [
        { "row": 45, "error": "Bus ABC-XXX not found" },
        { "row": 89, "error": "Invalid date format" }
      ]
    }
  }
}
```

---

### POST /fuel/upload/:uploadId/confirm
Confirm and process fuel upload.

**Response:**
```json
{
  "success": true,
  "data": {
    "processedRows": 148,
    "totalFuelLiters": 12500.5,
    "totalCost": 18125.73
  }
}
```

---

### GET /fuel/upload-history
Get history of fuel uploads.

---

## 16. Reports

### GET /reports/revenue-expenses
Revenue vs Expenses report.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| startDate | date | Period start (required) |
| endDate | date | Period end (required) |
| groupBy | string | "month", "client", "bus", "contract" |

**Response:**
```json
{
  "success": true,
  "data": {
    "period": { "start": "2026-01-01", "end": "2026-01-31" },
    "summary": {
      "revenue": 45000.00,
      "expenses": {
        "maintenance": 8500.00,
        "fuel": 12000.00,
        "parts": 3500.00,
        "insurance": 2500.00,
        "other": 1500.00,
        "total": 28000.00
      },
      "profit": 17000.00,
      "profitMargin": 37.78
    },
    "breakdown": [
      {
        "label": "Week 1",
        "revenue": 11250.00,
        "expenses": 7000.00,
        "profit": 4250.00
      }
    ],
    "trends": {
      "revenueChange": 7.5,
      "expensesChange": 3.2,
      "profitChange": 12.1
    }
  }
}
```

---

### GET /reports/fleet-utilization
Fleet utilization report.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| startDate | date | Period start |
| endDate | date | Period end |

**Response:**
```json
{
  "success": true,
  "data": {
    "period": { "start": "2026-01-01", "end": "2026-01-31" },
    "fleet": [
      {
        "bus": { "id": 1, "licensePlate": "ABC-123" },
        "trips": 32,
        "passengers": 580,
        "distanceKm": 2850,
        "revenue": 8500.00,
        "expenses": {
          "maintenance": 1200.00,
          "fuel": 2100.00,
          "total": 3300.00
        },
        "profit": 5200.00,
        "utilizationRate": 0.85,
        "daysActive": 26,
        "daysIdle": 5
      }
    ],
    "totals": {
      "totalTrips": 145,
      "totalPassengers": 2500,
      "avgUtilization": 0.78
    }
  }
}
```

---

### GET /reports/expense-analysis
Expense analysis report.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| startDate | date | Period start |
| endDate | date | Period end |
| groupBy | string | "category", "vendor", "bus" |

---

### GET /reports/cash-flow
Cash flow forecast.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| forecastMonths | number | Months to forecast (default: 3, max: 12) |

**Response:**
```json
{
  "success": true,
  "data": {
    "current": {
      "receivables": 18500.00,
      "payables": 6200.00,
      "netPosition": 12300.00
    },
    "forecast": [
      {
        "month": "2026-02",
        "expectedInflows": 42000.00,
        "expectedOutflows": 26000.00,
        "projectedBalance": 28300.00
      },
      {
        "month": "2026-03",
        "expectedInflows": 44000.00,
        "expectedOutflows": 27000.00,
        "projectedBalance": 45300.00
      }
    ],
    "alerts": []
  }
}
```

---

### GET /reports/aging-ar
Accounts Receivable aging report.

**Response:**
```json
{
  "success": true,
  "data": {
    "summary": {
      "current": 12000.00,
      "days1to30": 8500.00,
      "days31to60": 4200.00,
      "days61to90": 1500.00,
      "over90": 800.00,
      "total": 27000.00
    },
    "byClient": [
      {
        "client": { "id": 1, "name": "School ABC" },
        "current": 3000.00,
        "days1to30": 2500.00,
        "total": 5500.00
      }
    ]
  }
}
```

---

### GET /reports/aging-ap
Accounts Payable aging report (same structure as AR).

---

### GET /reports/tax-summary
Tax (VAT) summary report.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| startDate | date | Period start |
| endDate | date | Period end |

**Response:**
```json
{
  "success": true,
  "data": {
    "period": { "start": "2026-01-01", "end": "2026-03-31" },
    "vatCollected": 8550.00,
    "vatPaid": 5320.00,
    "netVat": 3230.00,
    "byMonth": [
      { "month": "2026-01", "collected": 2850.00, "paid": 1800.00, "net": 1050.00 }
    ]
  }
}
```

---

### GET /reports/client-analysis
Client revenue analysis.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| startDate | date | Period start |
| endDate | date | Period end |
| limit | number | Top N clients (default: 10) |

---

## 17. Settings

### GET /settings/company
Get company settings.

**Response:**
```json
{
  "success": true,
  "data": {
    "companyName": "Cyprus Bus Transport Ltd",
    "address": "100 Transport Avenue",
    "city": "Nicosia",
    "postalCode": "1000",
    "country": "Cyprus",
    "vatNumber": "CY99999999X",
    "phone": "+357 22 999999",
    "email": "info@cyprusbus.cy",
    "logoUrl": "https://storage.example.com/logo.png",
    "nextInvoiceNumber": 156,
    "defaultVatRate": 19.00,
    "defaultPaymentTermsDays": 30,
    "invoicePrefix": "INV-",
    "invoiceFooterText": "Payment due within 30 days..."
  }
}
```

---

### PUT /settings/company
Update company settings.

**Request:**
```json
{
  "companyName": "Cyprus Bus Transport Ltd",
  "defaultVatRate": 19.00,
  "defaultPaymentTermsDays": 30,
  "invoiceFooterText": "Updated terms..."
}
```

---

### POST /settings/company/logo
Upload company logo.

**Request:** `multipart/form-data`
- `file`: Image file (PNG, JPG, max 2MB)

---

### GET /export/all-data
Export all data for backup.

**Response:** JSON file download with all tables

---

## 18. Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `VALIDATION_ERROR` | 400 | Input validation failed |
| `UNAUTHORIZED` | 401 | Missing or invalid token |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `DUPLICATE_ENTRY` | 409 | Unique constraint violation |
| `CONFLICT` | 409 | Business rule conflict |
| `DRIVER_UNAVAILABLE` | 409 | Driver has scheduling conflict |
| `BUS_UNAVAILABLE` | 409 | Bus has scheduling conflict |
| `CAPACITY_EXCEEDED` | 400 | Passengers exceed bus capacity |
| `CERTIFICATION_EXPIRED` | 400 | Employee certification expired |
| `LICENSE_EXPIRED` | 400 | Bus license expired |
| `INVOICE_ALREADY_PAID` | 400 | Cannot modify paid invoice |
| `CANNOT_DELETE_WITH_PAYMENTS` | 400 | Has associated payments |
| `CANNOT_DELETE_ACTIVE` | 400 | Cannot delete active entity |
| `SEQUENTIAL_NUMBER_ERROR` | 500 | Invoice numbering issue |
| `FILE_TOO_LARGE` | 413 | Uploaded file exceeds limit |
| `INVALID_FILE_TYPE` | 400 | Unsupported file format |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

---

## Rate Limiting

| Endpoint | Limit |
|----------|-------|
| POST /auth/login | 5 requests/minute |
| POST /fuel/upload | 10 requests/hour |
| All other endpoints | 100 requests/minute |

---

## Changelog

| Version | Date | Changes |
|---------|------|---------|
| 2.0 | Jan 2026 | Initial API specification |
