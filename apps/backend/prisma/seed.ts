import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // Create admin user
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@buscompany.cy';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123456';
  const adminName = process.env.ADMIN_NAME || 'Administrator';

  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        name: adminName,
        isActive: true,
      },
    });
    console.log(`Admin user created: ${adminEmail}`);
  } else {
    console.log('Admin user already exists');
  }

  // Create company settings
  const existingSettings = await prisma.companySettings.findFirst();
  if (!existingSettings) {
    await prisma.companySettings.create({
      data: {
        companyName: 'Cyprus Bus Transport Ltd',
        address: '100 Transport Avenue',
        city: 'Nicosia',
        postalCode: '1000',
        country: 'Cyprus',
        vatNumber: 'CY99999999X',
        phone: '+357 22 999999',
        email: 'info@cyprusbus.cy',
        nextInvoiceNumber: 1,
        defaultVatRate: 19.00,
        defaultPaymentTermsDays: 30,
        invoicePrefix: 'INV-',
        invoiceFooterText: 'Payment is due within 30 days. Bank details: Bank of Cyprus, IBAN: CY00 0000 0000 0000 0000 0000 0000',
      },
    });
    console.log('Company settings created');
  }

  // Create sample buses
  const busCount = await prisma.bus.count();
  if (busCount === 0) {
    const buses = await prisma.bus.createMany({
      data: [
        {
          licensePlate: 'LCA-1001',
          vinNumber: 'WVWZZZ3CZWE000001',
          manufacturer: 'Mercedes-Benz',
          model: 'Sprinter 516',
          dateProduced: new Date('2020-03-15'),
          capacity: 22,
          currentMileage: 145000,
          status: 'Active',
          purchaseDate: new Date('2020-05-01'),
          purchaseCost: 65000,
        },
        {
          licensePlate: 'LCA-1002',
          vinNumber: 'WVWZZZ3CZWE000002',
          manufacturer: 'Mercedes-Benz',
          model: 'Sprinter 519',
          dateProduced: new Date('2021-06-20'),
          capacity: 24,
          currentMileage: 98000,
          status: 'Active',
          purchaseDate: new Date('2021-08-01'),
          purchaseCost: 72000,
        },
        {
          licensePlate: 'NIC-2001',
          vinNumber: 'WVWZZZ3CZWE000003',
          manufacturer: 'Iveco',
          model: 'Daily 50C',
          dateProduced: new Date('2019-01-10'),
          capacity: 19,
          currentMileage: 210000,
          status: 'Active',
          purchaseDate: new Date('2019-03-01'),
          purchaseCost: 55000,
        },
        {
          licensePlate: 'LIM-3001',
          vinNumber: 'WVWZZZ3CZWE000004',
          manufacturer: 'Mercedes-Benz',
          model: 'Tourismo',
          dateProduced: new Date('2022-08-15'),
          capacity: 50,
          currentMileage: 45000,
          status: 'Active',
          purchaseDate: new Date('2022-10-01'),
          purchaseCost: 185000,
        },
        {
          licensePlate: 'PAF-4001',
          vinNumber: 'WVWZZZ3CZWE000005',
          manufacturer: 'VDL',
          model: 'Citea',
          dateProduced: new Date('2018-05-20'),
          capacity: 35,
          currentMileage: 320000,
          status: 'Under_Maintenance',
          purchaseDate: new Date('2018-07-01'),
          purchaseCost: 120000,
        },
      ],
    });
    console.log(`Created ${buses.count} sample buses`);
  }

  // Create sample employees
  const employeeCount = await prisma.employee.count();
  if (employeeCount === 0) {
    const employees = await prisma.employee.createMany({
      data: [
        {
          firstName: 'Γιώργος',
          lastName: 'Παπαδόπουλος',
          email: 'g.papadopoulos@buscompany.cy',
          phone: '+357 99 100001',
          role: 'Driver',
          hireDate: new Date('2018-03-15'),
          status: 'Active',
        },
        {
          firstName: 'Μαρία',
          lastName: 'Κωνσταντίνου',
          email: 'm.konstantinou@buscompany.cy',
          phone: '+357 99 100002',
          role: 'Driver',
          hireDate: new Date('2019-06-01'),
          status: 'Active',
        },
        {
          firstName: 'Ανδρέας',
          lastName: 'Χριστοδούλου',
          email: 'a.christodoulou@buscompany.cy',
          phone: '+357 99 100003',
          role: 'Driver',
          hireDate: new Date('2020-09-15'),
          status: 'Active',
        },
        {
          firstName: 'Ελένη',
          lastName: 'Γεωργίου',
          email: 'e.georgiou@buscompany.cy',
          phone: '+357 99 100004',
          role: 'Escort',
          hireDate: new Date('2021-01-10'),
          status: 'Active',
        },
        {
          firstName: 'Νίκος',
          lastName: 'Αντωνίου',
          email: 'n.antoniou@buscompany.cy',
          phone: '+357 99 100005',
          role: 'Maintenance_Employee',
          hireDate: new Date('2017-05-20'),
          status: 'Active',
        },
      ],
    });
    console.log(`Created ${employees.count} sample employees`);
  }

  // Create sample clients
  const clientCount = await prisma.client.count();
  if (clientCount === 0) {
    const clients = await prisma.client.createMany({
      data: [
        {
          name: 'Δημοτικό Σχολείο Αγλαντζιάς',
          vatNumber: 'CY10000001X',
          email: 'info@aglantzia-school.cy',
          phone: '+357 22 300001',
          address: 'Λεωφόρος Αγλαντζιάς 50',
          city: 'Λευκωσία',
          postalCode: '2101',
          contactPerson: 'κ. Μιχαήλ',
          billingType: 'Monthly',
        },
        {
          name: 'Γυμνάσιο Στροβόλου',
          vatNumber: 'CY10000002X',
          email: 'info@strovolos-gym.cy',
          phone: '+357 22 300002',
          address: 'Οδός Στροβόλου 120',
          city: 'Λευκωσία',
          postalCode: '2020',
          contactPerson: 'κα. Ελένη',
          billingType: 'Monthly',
        },
        {
          name: 'Εθνική Φρουρά - Στρατόπεδο Λευκωσίας',
          vatNumber: 'CY10000003X',
          email: 'transport@army.cy',
          phone: '+357 22 400001',
          address: 'Στρατόπεδο Μακεδονίτισσας',
          city: 'Λευκωσία',
          postalCode: '1000',
          contactPerson: 'Λοχαγός Πέτρου',
          billingType: 'Monthly',
        },
        {
          name: 'Travel Cyprus Tours',
          vatNumber: 'CY10000004X',
          email: 'bookings@travelcyprus.cy',
          phone: '+357 22 500001',
          address: 'Μακαρίου 200',
          city: 'Λευκωσία',
          postalCode: '1000',
          contactPerson: 'Mr. Andreas',
          billingType: 'Per_Trip',
        },
        {
          name: 'Hotel Sunrise Beach',
          vatNumber: 'CY10000005X',
          email: 'transport@sunrisebeach.cy',
          phone: '+357 24 600001',
          address: 'Παραλία Πρωταρά',
          city: 'Πρωταράς',
          postalCode: '5295',
          contactPerson: 'κ. Κώστας',
          billingType: 'Per_Trip',
        },
      ],
    });
    console.log(`Created ${clients.count} sample clients`);
  }

  // Create sample vendors
  const vendorCount = await prisma.vendor.count();
  if (vendorCount === 0) {
    const vendors = await prisma.vendor.createMany({
      data: [
        {
          name: 'AutoService Cyprus',
          vatNumber: 'CY20000001X',
          email: 'service@autoservice.cy',
          phone: '+357 22 700001',
          address: 'Βιομηχανική Ζώνη Λακατάμιας',
          city: 'Λευκωσία',
          postalCode: '2300',
          contactPerson: 'κ. Μάριος',
          serviceTypes: ['Mechanic', 'Auto_Parts'],
          paymentTerms: 'Net 30',
        },
        {
          name: 'Petrolina Cyprus',
          vatNumber: 'CY20000002X',
          email: 'fleet@petrolina.cy',
          phone: '+357 22 700002',
          address: 'Λεωφόρος Λεμεσού 100',
          city: 'Λευκωσία',
          postalCode: '2000',
          contactPerson: 'κα. Άννα',
          serviceTypes: ['Fuel_Supplier'],
          paymentTerms: 'Net 15',
        },
        {
          name: 'TyrePlus Cyprus',
          vatNumber: 'CY20000003X',
          email: 'sales@tyreplus.cy',
          phone: '+357 22 700003',
          address: 'Βιομηχανική Ζώνη Ιδαλίου',
          city: 'Ιδάλιο',
          postalCode: '2540',
          contactPerson: 'κ. Γιάννης',
          serviceTypes: ['Tyre_Shop'],
          paymentTerms: 'Due on Receipt',
        },
        {
          name: 'Atlantic Insurance',
          vatNumber: 'CY20000004X',
          email: 'commercial@atlantic.cy',
          phone: '+357 22 700004',
          address: 'Κέντρο Λευκωσίας',
          city: 'Λευκωσία',
          postalCode: '1000',
          contactPerson: 'κ. Στέλιος',
          serviceTypes: ['Insurance'],
          paymentTerms: 'Net 60',
        },
      ],
    });
    console.log(`Created ${vendors.count} sample vendors`);
  }

  // Create sample routes
  const routeCount = await prisma.route.count();
  if (routeCount === 0) {
    const routes = await prisma.route.createMany({
      data: [
        {
          routeName: 'Λευκωσία - Λεμεσός',
          routeCode: 'NIC-LIM',
          startLocation: 'Λευκωσία Κέντρο',
          endLocation: 'Λεμεσός Λιμάνι',
          distanceKm: 85,
          estimatedDurationMinutes: 75,
          basePrice: 450,
          status: 'Active',
        },
        {
          routeName: 'Λευκωσία - Αεροδρόμιο Λάρνακας',
          routeCode: 'NIC-LCA',
          startLocation: 'Λευκωσία Κέντρο',
          endLocation: 'Αεροδρόμιο Λάρνακας',
          distanceKm: 52,
          estimatedDurationMinutes: 45,
          basePrice: 280,
          status: 'Active',
        },
        {
          routeName: 'Σχολική Διαδρομή Αγλαντζιά',
          routeCode: 'SCH-AGL',
          startLocation: 'Αγλαντζιά - Σημείο Α',
          endLocation: 'Δημοτικό Σχολείο Αγλαντζιάς',
          distanceKm: 8,
          estimatedDurationMinutes: 25,
          basePrice: 80,
          status: 'Active',
        },
        {
          routeName: 'Σχολική Διαδρομή Στρόβολος',
          routeCode: 'SCH-STR',
          startLocation: 'Στρόβολος - Σημείο Α',
          endLocation: 'Γυμνάσιο Στροβόλου',
          distanceKm: 6,
          estimatedDurationMinutes: 20,
          basePrice: 70,
          status: 'Active',
        },
      ],
    });
    console.log(`Created ${routes.count} sample routes`);
  }

  console.log('Database seeding completed!');
}

main()
  .catch((e) => {
    console.error('Error seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
