/**
 * Preureal — QA del Detector d'Oportunitats (v93): prepara l'escenari local.
 *
 * Crea (idempotent) els usuaris de prova del navegador contra el PG local:
 *  - qa.pro@preureal.cat (PRO amb subscripció demo vigent — syncUserPlan la
 *    demana: sense Subscription activa el pla es degrada a FREE en entrar)
 *  - qa.admin@preureal.cat (ADMIN, per al panell Oportunitats IOC)
 * I genera un PDF de mostra de la fitxa (scripts/qa_pdf_sample.ts fa el PDF).
 *
 * Ús: DATABASE_URL=postgresql://preureal@127.0.0.1:5432/preureal \
 *      npx tsx scripts/qa_detector_setup.ts
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const db = new PrismaClient();

async function ensureUser(email: string, role: "USER" | "ADMIN") {
  const hash = await bcrypt.hash(role === "ADMIN" ? "QaAdmin1234!" : "QaPro1234!", 10);
  const u = await db.user.upsert({
    where: { email },
    create: { email, passwordHash: hash, name: `QA ${role}`, role, plan: "PRO", emailVerifiedAt: new Date() },
    update: { role, plan: "PRO", passwordHash: hash, emailVerifiedAt: new Date() },
  });
  return u;
}

async function main() {
  const pro = await ensureUser("qa.pro@preureal.cat", "USER");
  const active = await db.subscription.findFirst({ where: { userId: pro.id, status: "active" } });
  if (!active) {
    await db.subscription.create({
      data: {
        userId: pro.id,
        stripeCustomerId: "cus_qa_demo",
        stripeSubscriptionId: "sub_qa_demo_oportunitats",
        plan: "PRO",
        status: "active",
        billingInterval: "month",
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
        demo: true,
      },
    });
    console.log("· subscripció demo creada (qa.pro)");
  }
  await ensureUser("qa.admin@preureal.cat", "ADMIN");
  console.log("✓ usuaris QA a punt (qa.pro / qa.admin)");
  process.exit(0);
}

main().catch((e) => {
  console.error("✗", e);
  process.exit(1);
});
