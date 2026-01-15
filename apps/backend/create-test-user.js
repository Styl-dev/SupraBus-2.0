require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function createTestUser() {
  try {
    // Test user credentials
    const email = 'test@example.com';
    const password = 'Test123456';
    const name = 'Test User';

    // Hash the password with bcrypt (salt rounds: 12, same as in the app)
    console.log('Hashing password...');
    const passwordHash = await bcrypt.hash(password, 12);

    // Create the user
    console.log('Creating user in database...');
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        isActive: true,
      },
    });

    console.log('\n✅ Test user created successfully!');
    console.log('\n📋 Login Credentials:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`Email:    ${email}`);
    console.log(`Password: ${password}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    console.log(`User ID: ${user.id}`);
    console.log(`Created at: ${user.createdAt}`);

  } catch (error) {
    if (error.code === 'P2002') {
      console.error('\n❌ Error: A user with this email already exists.');
      console.log('Try using the existing credentials or delete the user first.\n');
    } else {
      console.error('\n❌ Error creating user:', error.message);
    }
  } finally {
    await prisma.$disconnect();
  }
}

createTestUser();
